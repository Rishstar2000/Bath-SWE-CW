import { describe, expect, it } from 'vitest';
import { CATALOGUE } from '../src/services/food/catalogue.js';
import { getDiscounts, getPrices, setPriceAdapter, sampleAdapter } from '../src/services/food/prices.js';

describe('price source adapter (D2, D6)', () => {
  it('labels 100% of prices with source, date and estimate flag', async () => {
    const all = [];
    for (const item of CATALOGUE) all.push(...(await getPrices(item.aliases[0])).prices);
    all.push(...(await getPrices('dragon fruit chutney')).prices);
    expect(all.length).toBeGreaterThan(1000);
    for (const p of all) {
      expect(p.source).toBeTruthy();
      expect(p.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(typeof p.isEstimate).toBe('boolean');
      expect(Number.isInteger(p.pence)).toBe(true);
    }
  });

  it('labels an unmatched item as a fallback estimate', async () => {
    const { item, prices } = await getPrices('dragon fruit chutney');
    expect(item).toBeNull();
    expect(prices.every((p) => p.sourceType === 'fallback' && p.isEstimate)).toBe(true);
  });

  it('getDiscounts returns only discounted items for a chain', async () => {
    const deals = await getDiscounts('tesco', { week: '2026-12-07' });
    expect(deals.length).toBeGreaterThan(0);
    for (const d of deals) {
      expect(d.chain).toBe('tesco');
      expect(d.pence).toBeLessThan(d.regularPence);
    }
  });

  it('swapping the adapter changes prices without touching callers (D6)', async () => {
    const fake = { name: 'fake', pricesForItem: async () => [{ chain: 'tesco', chainName: 'Tesco', pence: 1, source: 'Fake live feed', sourceType: 'live', asOf: '2026-12-08', isEstimate: false }], discounts: async () => [] };
    setPriceAdapter(fake);
    const { prices } = await getPrices('milk');
    expect(prices[0]).toMatchObject({ pence: 1, sourceType: 'live' });
    setPriceAdapter(sampleAdapter);
  });
});
