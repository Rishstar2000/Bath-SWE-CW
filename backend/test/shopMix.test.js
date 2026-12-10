import { describe, expect, it } from 'vitest';
import { normalisePrefs, shopMixes } from '../src/services/food/shopMix.js';

const home = { lat: 51.38, lng: -2.36 };
const near = (dLat) => ({ lat: 51.38 + dLat, lng: -2.36 });
const stores = [
  { id: 'a1', chain: 'aldi', chainName: 'Aldi', name: 'Aldi', ...near(0.005) }, // ~550 m
  { id: 't1', chain: 'tesco', chainName: 'Tesco', name: 'Tesco', ...near(-0.004) },
  { id: 'l1', chain: 'lidl', chainName: 'Lidl', name: 'Lidl', ...near(0.03) }, // ~3.3 km
];
const item = (key, prices) => ({ key, name: key, prices: Object.entries(prices).map(([chain, pence]) => ({ chain, pence, sourceType: 'sample' })) });

describe('shop mixes (FR-4.2)', () => {
  const items = [item('milk', { aldi: 150, tesco: 160, lidl: 140 }), item('rice', { aldi: 200, tesco: 120, lidl: 210 }), item('eggs', { aldi: 250, tesco: 300, lidl: 240 })];

  it('compares single shops and two-shop splits, putting each item at the cheaper shop', () => {
    const { options } = shopMixes({ items, stores, home });
    const split = options.find((o) => o.id === 'aldi+tesco' || o.id === 'tesco+aldi');
    expect(split.goodsPence).toBe(150 + 120 + 250);
    expect(split.shops.find((s) => s.chain === 'tesco').items.map((i) => i.key)).toEqual(['rice']);
  });

  it('AT-02C: a two-shop mix whose bus fares outweigh the saving is not called cheaper', () => {
    const { options } = shopMixes({ items, stores, home, prefs: { travel: 'bus', farePence: 200 } });
    const split = options.find((o) => o.shops.length === 2 && o.shops.some((s) => s.chain === 'tesco') && o.shops.some((s) => s.chain === 'aldi'));
    expect(split.travelPence).toBe(600);
    expect(split.cheaperThanOneShop).toBe(false);
  });

  it('walking, the same split is cheaper overall and says by how much', () => {
    const { options } = shopMixes({ items, stores, home, prefs: { travel: 'walk' } });
    const split = options.find((o) => o.id.includes('aldi') && o.id.includes('tesco'));
    expect(split.cheaperThanOneShop).toBe(true);
    expect(split.savingVsBestSinglePence).toBeGreaterThan(0);
  });

  it('ranking distance first favours the nearest single shop', () => {
    const { options } = shopMixes({ items, stores, home, prefs: { rank: ['distance', 'shops', 'price'] } });
    expect(options[0].shops).toHaveLength(1);
    expect(options[0].shops[0].chain).toBe('tesco');
  });

  it('AT-02D: maxShops 1 only offers single shops', () => {
    const { options } = shopMixes({ items, stores, home, prefs: { maxShops: 1 } });
    expect(options.every((o) => o.shops.length === 1)).toBe(true);
  });

  it('drops a shop that would have nothing to buy', () => {
    const one = [item('milk', { aldi: 100, tesco: 160 })];
    const { options } = shopMixes({ items: one, stores, home });
    expect(options.every((o) => o.shops.length === 1)).toBe(true);
  });

  it('cleans up bad preferences', () => {
    expect(normalisePrefs({ rank: ['x'], maxShops: 9, travel: 'jetpack' })).toEqual({ rank: ['price', 'shops', 'distance'], maxShops: 2, travel: 'walk', farePence: 0 });
  });
});
