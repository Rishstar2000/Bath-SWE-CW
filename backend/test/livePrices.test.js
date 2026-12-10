import { describe, expect, it } from 'vitest';
import { getCatalogueItem } from '../src/services/food/catalogue.js';
import { liveAdapter } from '../src/services/food/prices.js';
import { matchScore, pickBest, searchShop, toPrice } from '../src/services/food/livePrices.js';

const r = (name, price, extra = {}) => ({ name, price, packageSize: null, scrapedAt: '2026-12-08T07:00:00.000Z', ...extra });

describe('live price matching', () => {
  const carrots = getCatalogueItem('carrot');
  const milk = getCatalogueItem('milk');

  it('rejects products that only mention the ingredient', () => {
    expect(matchScore(carrots, r('Carrot Cake Slices', 1.5))).toBe(0);
    expect(matchScore(getCatalogueItem('tomato'), r('Heinz Cream of Tomato Soup 400g', 1.2))).toBe(0);
    expect(matchScore(getCatalogueItem('onion'), r('Walkers Cheese & Onion Crisps', 1.25))).toBe(0);
    expect(matchScore(carrots, r('Garden Peas 1kg', 1))).toBe(0);
  });

  it('prefers the plain product near the catalogue pack size, then the cheapest', () => {
    const best = pickBest(carrots, [
      r('Carrot and Swede Mash 400g', 1.6),
      r('Organic Carrots 500g', 0.9),
      r('Carrots 1kg', 0.55, { packageSize: '1kg' }),
    ]);
    expect(best).toMatchObject({ product: 'Carrots 1kg', pence: 55 });
  });

  it('prefers an in-stock product over an out-of-stock one', () => {
    const best = pickBest(milk, [r('Semi Skimmed Milk 2.272L', 1.45, { isInStock: false }), r('Whole Milk 2.272L', 1.55)]);
    expect(best.product).toBe('Whole Milk 2.272L');
  });

  it('turns a was-price into a real discount', () => {
    const best = pickBest(carrots, [r('Carrots 1kg', 0.4, { wasPrice: 0.6, promotion: 'Now 40p, was 60p' })]);
    expect(best).toMatchObject({ pence: 40, regularPence: 60, discountPct: 33 });
  });

  it('returns nothing when no result matches', () => {
    expect(pickBest(carrots, [r('Dog food', 2)])).toBeNull();
    expect(pickBest(carrots, [])).toBeNull();
  });

  it('labels a live price with its shop, source and date (D2)', () => {
    const p = toPrice('aldi', 'carrot', { product: 'Carrots 1kg', pack: '1kg', pence: 55, regularPence: 55, discountPct: null, scrapedAt: '2026-12-08T07:00:00.000Z' });
    expect(p).toMatchObject({ chain: 'aldi', chainName: 'Aldi', sourceType: 'live', isEstimate: false, asOf: '2026-12-08' });
    expect(p.source).toMatch(/Aldi website, via UK Supermarket Prices API/);
  });
});

describe('live adapter (D6)', () => {
  const table = new Map([['aldi:carrot', { product: 'Carrots 1kg', pack: '1kg', pence: 49, regularPence: 49, discountPct: null, scrapedAt: '2026-12-08T07:00:00Z' }]]);
  const adapter = liveAdapter({ load: async () => table });

  it('uses the live price where there is one and keeps sample prices elsewhere', async () => {
    const prices = await adapter.pricesForItem(getCatalogueItem('carrot'), { week: '2026-12-07' });
    const aldi = prices.find((p) => p.chain === 'aldi');
    expect(aldi).toMatchObject({ pence: 49, sourceType: 'live', isEstimate: false });
    expect(prices.filter((p) => p.sourceType === 'sample').length).toBe(prices.length - 1);
    expect(prices.filter((p) => p.sourceType === 'sample').every((p) => p.isEstimate)).toBe(true);
  });

  it('a live price with no offer removes the simulated deal for that shop', async () => {
    const live = liveAdapter({ load: async () => new Map([['tesco:onion', { product: 'Onions 1kg', pence: 85, regularPence: 85, discountPct: null, scrapedAt: '2026-12-08' }]]) });
    const deals = await live.discounts('tesco', { week: '2026-12-07' });
    expect(deals.find((d) => d.itemKey === 'onion')).toBeUndefined();
    // and the list prices the onion at the live 85p
    const tesco = (await live.pricesForItem(getCatalogueItem('onion'), { week: '2026-12-07' })).find((p) => p.chain === 'tesco');
    expect(tesco).toMatchObject({ pence: 85, sourceType: 'live', isEstimate: false });
  });
});

describe('searchShop', () => {
  it('sends the key and host headers and reads results', async () => {
    let seen;
    const fetchImpl = async (url, init) => {
      seen = { url, headers: init.headers };
      return { ok: true, json: async () => ({ site: 'aldi', results: [r('Carrots 1kg', 0.49)] }) };
    };
    const results = await searchShop('aldi', 'Carrots', { fetchImpl, key: 'test-key' });
    expect(results).toHaveLength(1);
    expect(seen.url).toContain('/grocery-uk/search?store=aldi&query=Carrots');
    expect(seen.headers['x-rapidapi-key']).toBe('test-key');
  });

  it('throws on an error status so the caller keeps sample prices', async () => {
    await expect(searchShop('aldi', 'x', { fetchImpl: async () => ({ ok: false, status: 429 }), key: 'k' })).rejects.toThrow('429');
  });
});

describe('refresh safety', () => {
  it('reports the HTTP status of a refused call so the refresh can stop', async () => {
    const err = await searchShop('aldi', 'x', { fetchImpl: async () => ({ ok: false, status: 403 }), key: 'k' }).catch((e) => e);
    expect(err.status).toBe(403);
  });
});

describe('matching rules from the first live run', () => {
  it('egg noodles are not eggs', () => {
    expect(matchScore(getCatalogueItem('eggs'), r('Medium Egg Noodles', 0.95))).toBe(0);
    expect(pickBest(getCatalogueItem('eggs'), [r('Medium Egg Noodles', 0.95), r('Free Range Eggs 12 pack', 2.69)]).product).toBe('Free Range Eggs 12 pack');
  });
  it('thighs beat drumsticks even when drumsticks are cheaper', () => {
    const best = pickBest(getCatalogueItem('chicken-thigh'), [r('Chicken Drumsticks', 2.15, { packageSize: '1 kg' }), r('British Chicken Thighs', 2.79, { packageSize: '1 kg' })]);
    expect(best.product).toBe('British Chicken Thighs');
  });
  it('fresh milk beats UHT', () => {
    const best = pickBest(getCatalogueItem('milk'), [r('UHT Semi Skimmed Milk', 0.95, { packageSize: '1 l' }), r('British Semi Skimmed Milk 4 Pints', 1.45, { packageSize: '2.272 l' })]);
    expect(best.product).toBe('British Semi Skimmed Milk 4 Pints');
  });
});
