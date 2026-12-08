// Receipt reading (FR-3.2). Pure: takes the text of a till receipt (from the phone's OCR, or
// pasted from an online order email) and returns the food lines it recognises, with prices.
// Supermarket receipts abbreviate hard ("CHKN BRST FLLT", "SS MILK 4PT"), so common
// abbreviations are expanded before matching against the catalogue.
import { CATALOGUE, SHELF_LIFE_DAYS, matchCatalogue, normaliseName } from './catalogue.js';

const SKIP = /\b(sub ?total|total|balance|vat|change|cash|card|visa|mastercard|contactless|debit|credit|savings?|you saved|points?|clubcard|nectar|bag charge|carrier bag|multibuy|promotion|price cut|refund|tender|auth|merchant|terminal|receipt|thank you|tel|www|store|opening|items? sold)\b/i;

// Receipt shorthand -> words the catalogue knows. Whole words only.
const ABBREVIATIONS = [
  [/\b(chkn|chick)\b/g, 'chicken'], [/\bbrst\b/g, 'breast'], [/\bfllts?\b/g, 'fillets'], [/\bthgh?s?\b/g, 'thighs'],
  [/\bss\b/g, 'semi skimmed'], [/\bsemi skim\b/g, 'semi skimmed'], [/\bmlk\b/g, 'milk'], [/\b(\d+) ?pt\b/g, '$1 pint'],
  [/\bbrd\b/g, 'bread'], [/\bwht\b/g, 'white'], [/\bwmeal\b/g, 'wholemeal'], [/\btoms?\b/g, 'tomatoes'],
  [/\bchpd\b/g, 'chopped'], [/\bpots?\b/g, 'potatoes'], [/\bmush(rooms?|rms?)?\b/g, 'mushrooms'],
  [/\bbanan(as)?\b/g, 'bananas'], [/\bbf\b/g, 'beef'], [/\bmnce\b/g, 'mince'],
  [/\bchedd?r?\b/g, 'cheddar'], [/\bmat(ure)? chdr\b/g, 'cheddar'], [/\bfr(ee)? ?r(ange)?\b/g, 'free range'], [/\beggs? x? ?\d+\b/g, 'eggs'],
  [/\bspag\b/g, 'spaghetti'], [/\bbasmti\b/g, 'basmati'], [/\bgrlc\b/g, 'garlic'], [/\bcarr?ots?\b/g, 'carrots'],
  [/\bbroc\b/g, 'broccoli'], [/\bpep(per)?s\b/g, 'peppers'], [/\bspnch\b/g, 'spinach'], [/\byog(hurt|urt)?\b/g, 'yogurt'],
  [/\bbttr\b/g, 'butter'], [/\bsaus(ages?)?\b/g, 'sausages'], [/\bbcn\b/g, 'bacon'], [/\bstk\b/g, 'stock'],
  [/\bveg\b/g, 'vegetable'], [/\boil veg\b/g, 'vegetable oil'], [/\bevoo\b/g, 'extra virgin olive oil'], [/\bpasata\b/g, 'passata'],
];

function expand(line) {
  let t = ` ${line.toLowerCase().replace(/[^a-z0-9.£ ]+/g, ' ').replace(/\s+/g, ' ')} `;
  for (const [re, to] of ABBREVIATIONS) t = t.replace(re, to);
  return t.trim();
}

// ---------- Reading through OCR mistakes ----------
// A photo read by OCR swaps look-alike characters: BROCCOLT for BROCCOLI, CHEN for CHKN, 55 for SS.
// When a line doesn't match as read, each unknown word is swapped for the closest food word
// (one letter out, or two for long words) and the line is tried again.
const RECEIPT_WORDS = ['chkn', 'brst', 'fllt', 'fllts', 'thgh', 'thghs', 'mlk', 'brd', 'wht', 'wmeal', 'toms', 'chpd', 'mnce', 'spag', 'basmti', 'grlc', 'broc', 'spnch', 'bttr', 'bcn', 'evoo', 'pasata', 'semi', 'skimmed', 'pint', 'pints', 'free', 'range'];
const VOCAB = new Set([
  ...RECEIPT_WORDS,
  ...CATALOGUE.flatMap((i) => [normaliseName(i.name), ...i.aliases]).flatMap((t) => t.split(/\s+/)).filter((w) => w.length >= 4),
]);
const VOCAB_LIST = [...VOCAB];

// OCR swaps letters for look-alikes; it rarely adds or drops them. So only words of the same length
// count, with the same first letter, and at most one swapped letter (two in words of 7 or more).
function swaps(a, b) {
  if (a.length !== b.length || a[0] !== b[0]) return 9;
  let n = 0;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) n += 1;
  return n;
}

export function correctOcr(label) {
  return label
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => {
      if (i === 0 && /^[5s]{2}$/.test(w)) return 'ss'; // "55 MILK" is semi-skimmed
      const word = w.replace(/[^a-z0-9]/g, '');
      if (word.length < 4 || /^\d/.test(word) || VOCAB.has(word)) return w;
      const letters = word.replace(/0/g, 'o').replace(/1/g, 'i').replace(/5/g, 's').replace(/8/g, 'b');
      if (VOCAB.has(letters)) return letters;
      const limit = letters.length >= 7 ? 2 : 1;
      let best = null;
      let bestD = limit + 1;
      let tie = false;
      for (const v of VOCAB_LIST) {
        const d = swaps(letters, v);
        if (d < bestD) [best, bestD, tie] = [v, d, false];
        else if (d === bestD && v !== best) tie = true;
      }
      return best && !tie ? best : w;
    })
    .join(' ');
}

// "2 x £0.85" or "2 @ 0.85" quantity lines that follow an item.
const MULTI = /^\s*(\d+)\s*[x@]\s*£?(\d+\.\d{2})/i;
// A price at the end of the line, then perhaps a VAT code letter (which OCR sometimes reads as a digit: "0.898").
const PRICE_AT_END = /(-?)£?\s?(\d{1,3}[.,]\d{2})\s*[a-z*0-9]?\s*$/i;
const PAYMENT = /\b(card|cash|visa|mastercard|contactless|debit|credit|amex|change due|tender)\b/i;
const pence = (m) => Math.round(Number(m[2].replace(',', '.')) * 100);

export function parseReceipt(text, today) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items = [];
  const unmatched = [];
  let totalPence = null;
  const payments = [];
  let adjustPence = 0; // discounts (negative) and bag charges, so the lines can be checked against the total
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    if (/\bt[o0]ta[l1i]\b/i.test(raw) && !/sub ?total/i.test(raw)) {
      const m = raw.match(PRICE_AT_END);
      if (m) totalPence = pence(m);
      continue;
    }
    if (PAYMENT.test(raw)) {
      const m = raw.match(PRICE_AT_END);
      if (m && m[1] !== '-') payments.push(pence(m));
      continue;
    }
    const multi = raw.match(MULTI);
    if (multi && items.length) {
      items[items.length - 1].quantity = Number(multi[1]);
      continue;
    }
    const priced = raw.match(PRICE_AT_END);
    if (priced?.[1] === '-') {
      adjustPence -= pence(priced); // a discount line
      continue;
    }
    if (SKIP.test(raw)) {
      if (priced && /\b(bag|carrier)\b/i.test(raw)) adjustPence += pence(priced);
      continue;
    }
    if (!priced) continue;
    const label = raw.slice(0, priced.index).trim();
    if (label.length < 2) continue;
    const pricePence = pence(priced);
    const item = matchCatalogue(expand(correctOcr(label))) ?? matchCatalogue(expand(label));
    if (!item) {
      unmatched.push({ raw: label, pricePence });
      continue;
    }
    const days = SHELF_LIFE_DAYS[item.category];
    items.push({
      raw: label,
      name: item.name,
      itemKey: item.key,
      category: item.category,
      quantity: 1,
      pricePence,
      expiryDate: days && today ? addDaysIso(today, days) : null,
    });
  }
  // Merge repeated lines of the same thing ("ONIONS 0.80" twice).
  const merged = [];
  for (const it of items) {
    const prev = merged.find((m) => m.itemKey === it.itemKey && m.pricePence === it.pricePence);
    if (prev) prev.quantity += it.quantity;
    else merged.push({ ...it });
  }
  const linesPence = merged.reduce((s, i) => s + i.pricePence * i.quantity, 0) + unmatched.reduce((s, u) => s + u.pricePence, 0) + adjustPence;
  // Trust the printed total only if something backs it up: the lines add up to it, or the card or
  // cash payment matches it. OCR misreads digits ("8.07" as "5.07"), and a wrong total would go
  // straight into the budget.
  const near = (a, b) => Math.abs(a - b) <= 2;
  let total = null;
  let totalCheck = null;
  if (totalPence !== null && (near(totalPence, linesPence) || payments.some((p) => near(p, totalPence)))) total = totalPence;
  else if (payments.some((p) => near(p, linesPence))) total = linesPence;
  else if (totalPence !== null && payments.length && payments.every((p) => p === payments[0])) total = payments[0];
  if (totalPence !== null && total !== totalPence) totalCheck = `The total looked like ${(totalPence / 100).toFixed(2)} but the receipt doesn't add up to that, so check it.`;
  return { items: merged, unmatched, totalPence: total ?? linesPence, totalFromReceipt: total !== null, totalCheck };
}

function addDaysIso(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
