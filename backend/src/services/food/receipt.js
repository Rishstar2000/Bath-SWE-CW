// Receipt reading (FR-3.2). Pure: takes the text of a till receipt (from the phone's OCR, or
// pasted from an online order email) and returns the food lines it recognises, with prices.
// Supermarket receipts abbreviate hard ("CHKN BRST FLLT", "SS MILK 4PT"), so common
// abbreviations are expanded before matching against the catalogue.
import { SHELF_LIFE_DAYS, matchCatalogue } from './catalogue.js';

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

// "2 x £0.85" or "2 @ 0.85" quantity lines that follow an item.
const MULTI = /^\s*(\d+)\s*[x@]\s*£?(\d+\.\d{2})/i;
const PRICE_AT_END = /(-?)£?\s?(\d{1,3}\.\d{2})\s*[a-z*]?\s*$/i;

export function parseReceipt(text, today) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items = [];
  const unmatched = [];
  let totalPence = null;
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    if (/\btotal\b/i.test(raw) && !/sub ?total/i.test(raw)) {
      const m = raw.match(PRICE_AT_END);
      if (m) totalPence = Math.round(Number(m[2]) * 100);
      continue;
    }
    const multi = raw.match(MULTI);
    if (multi && items.length) {
      items[items.length - 1].quantity = Number(multi[1]);
      continue;
    }
    if (SKIP.test(raw)) continue;
    const priced = raw.match(PRICE_AT_END);
    if (!priced || priced[1] === '-') continue; // no price, or a discount line
    const label = raw.slice(0, priced.index).trim();
    if (label.length < 2) continue;
    const pricePence = Math.round(Number(priced[2]) * 100);
    const item = matchCatalogue(expand(label));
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
  const itemsPence = merged.reduce((s, i) => s + i.pricePence * i.quantity, 0) + unmatched.reduce((s, u) => s + u.pricePence, 0);
  return { items: merged, unmatched, totalPence: totalPence ?? itemsPence, totalFromReceipt: totalPence !== null };
}

function addDaysIso(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
