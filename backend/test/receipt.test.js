import { describe, expect, it } from 'vitest';
import { parseReceipt } from '../src/services/food/receipt.js';

const RECEIPT = `ALDI STORES
Bath Road
SS MILK 4PT            1.45 A
CHKN THGHS 1KG         2.95 A
BRIT CARROTS 1KG       0.75 A
ONIONS LOOSE           0.80 A
   2 x 0.80
CHPD TOMS 400G         0.45 A
PRICE CUT             -0.20
DISH SPONGE 3PK        0.99 B
BAG CHARGE             0.10
SUBTOTAL               8.09
TOTAL                  8.09
VISA CONTACTLESS       8.09
CHANGE DUE             0.00`;

describe('receipt reading (FR-3.2)', () => {
  const r = parseReceipt(RECEIPT, '2026-12-08');

  it('finds the food lines with their prices', () => {
    const byKey = Object.fromEntries(r.items.map((i) => [i.itemKey, i]));
    expect(byKey.milk.pricePence).toBe(145);
    expect(byKey['chicken-thigh'].pricePence).toBe(295);
    expect(byKey.carrot.pricePence).toBe(75);
    expect(byKey['tinned-tomatoes'] ?? byKey.tomato).toBeTruthy();
  });

  it('reads a quantity line onto the item above it', () => {
    expect(r.items.find((i) => i.itemKey === 'onion').quantity).toBe(2);
  });

  it('skips totals, payments, bag charges and discounts', () => {
    const raws = [...r.items, ...r.unmatched].map((i) => i.raw.toLowerCase());
    expect(raws.some((x) => /total|visa|change|bag|price cut/.test(x))).toBe(false);
  });

  it('keeps non-food lines aside instead of guessing', () => {
    expect(r.unmatched.map((u) => u.raw)).toContain('DISH SPONGE 3PK');
  });

  it('uses the printed total and suggests use-by dates', () => {
    expect(r.totalPence).toBe(809);
    expect(r.totalFromReceipt).toBe(true);
    expect(r.items.find((i) => i.itemKey === 'chicken-thigh').expiryDate).toBe('2026-12-11');
  });

  it('copes with empty input', () => {
    expect(parseReceipt('', '2026-12-08')).toMatchObject({ items: [], unmatched: [], totalPence: 0 });
  });
});

describe('receipt photos read by OCR', () => {
  // What Tesseract really produced from test photos (see ui-tests/scanning.spec.js).
  const OCR = `ALDT STORES
BATH, WELLSWAY
55 MILK 4PT 1.45 A
CHEN THIGHS 1KG 3.29 A
BROCCOLT 0.69 A
BASWATI RICE 1KG 1.75 A
WASHING UP LIQUID 0.898
TOTAL, 5.07
carD 8.07`;
  const r = parseReceipt(OCR, '2026-12-08');

  it('reads through look-alike letters', () => {
    expect(r.items.map((i) => i.itemKey).sort()).toEqual(['basmati', 'broccoli', 'chicken-thigh', 'milk'].sort());
  });
  it('keeps a line whose VAT letter was read as a digit, and leaves non-food alone', () => {
    expect(r.unmatched).toEqual([{ raw: 'WASHING UP LIQUID', pricePence: 89 }]);
  });
  it('does not trust a misread total: the card payment and the lines agree on 8.07', () => {
    expect(r.totalPence).toBe(807);
    expect(r.totalCheck).toMatch(/5\.07/);
  });
  it('trusts a total the card payment confirms, even with discounts', () => {
    const t = parseReceipt('MILK 1.45\nEGGS 1.39\nCLUBCARD SAVING -0.20\nTOTAL 2.64\nCARD 2.64', '2026-12-08');
    expect(t).toMatchObject({ totalPence: 264, totalFromReceipt: true, totalCheck: null });
  });
  it('does not invent food from unrelated words', () => {
    const t = parseReceipt('DISHWASHER TABS 3.50\nKITCHEN ROLL 1.20\nTOTAL 4.70', '2026-12-08');
    expect(t.items).toEqual([]);
  });
});
