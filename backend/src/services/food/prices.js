// Price Source Adapter (D2, D6). The planner and shopping list only ever call this module.
// Every price it returns carries: source, sourceType ('sample' | 'live' | 'fallback'), asOf date and isEstimate.
// A live feed (RapidAPI) replaces the sample adapter by changing only this file's adapter choice.
import crypto from 'node:crypto';
import { CATALOGUE, CHAINS, SAMPLE_DATASET, chainByKey, matchCatalogue, normaliseName } from './catalogue.js';
import { isoWeekKey, today } from '../../lib/dates.js';

function hashUnit(s) {
  const h = crypto.createHash('sha1').update(s).digest();
  return h.readUInt32BE(0) / 0xffffffff;
}

const roundPrice = (p) => {
  // Shelf-price style: round to a price ending in 5 or 9.
  const r = Math.max(15, Math.round(p));
  const tens = Math.floor(r / 10) * 10;
  const unit = r - tens;
  return unit <= 5 ? tens + 5 : tens + 9;
};

const DISCOUNT_STEPS = [15, 20, 25, 33];

function discountFor(itemKey, chainKey, week) {
  const u = hashUnit(`disc:${week}:${itemKey}:${chainKey}`);
  if (u > 0.1) return null;
  return DISCOUNT_STEPS[Math.floor(hashUnit(`pct:${week}:${itemKey}:${chainKey}`) * DISCOUNT_STEPS.length)];
}

function samplePrice(item, chain, week) {
  const variance = 0.94 + hashUnit(`var:${item.key}:${chain.key}`) * 0.12;
  const regular = roundPrice(item.basePence * chain.index * variance);
  const pct = discountFor(item.key, chain.key, week);
  const pence = pct ? roundPrice(regular * (1 - pct / 100)) : regular;
  return {
    itemKey: item.key,
    chain: chain.key,
    chainName: chain.name,
    product: item.name,
    pack: item.pack,
    pence,
    regularPence: regular,
    discountPct: pct ?? null,
    source: SAMPLE_DATASET.label,
    sourceType: 'sample',
    asOf: SAMPLE_DATASET.asOf,
    isEstimate: true,
  };
}

export const sampleAdapter = {
  name: 'sample',
  async pricesForItem(item, { week = isoWeekKey() } = {}) {
    return CHAINS.map((chain) => samplePrice(item, chain, week));
  },
  async discounts(chainKey, { week = isoWeekKey() } = {}) {
    const chain = chainByKey(chainKey);
    if (!chain) return [];
    return CATALOGUE.map((item) => samplePrice(item, chain, week)).filter((p) => p.discountPct);
  },
};

// Optional live adapter for the RapidAPI "UK Supermarkets Product Pricing" API.
// The response shape is mapped defensively; anything unexpected falls back to sample data.
export function rapidApiAdapter({ key, host, path = '/search', fetchImpl = fetch, cache }) {
  async function search(query) {
    const cacheKey = `rapid:${normaliseName(query)}`;
    const hit = cache ? await cache.get(cacheKey, 24 * 3600) : null;
    if (hit) return hit;
    const url = `https://${host}${path}?query=${encodeURIComponent(query)}`;
    const res = await fetchImpl(url, {
      headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': host },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`RapidAPI ${res.status}`);
    const json = await res.json();
    const list = Array.isArray(json) ? json : json.results || json.products || json.data || [];
    if (cache) await cache.set(cacheKey, list);
    return list;
  }
  return {
    name: 'rapidapi',
    async pricesForItem(item, opts) {
      try {
        const rows = await search(item.name);
        const byChain = new Map();
        for (const r of rows) {
          const chain = chainByKey(normaliseName(r.supermarket || r.store || r.retailer || '').replace(/\s/g, ''));
          const price = Number(r.price ?? r.current_price ?? r.priceGBP);
          if (!chain || !Number.isFinite(price) || byChain.has(chain.key)) continue;
          byChain.set(chain.key, {
            chain: chain.key,
            chainName: chain.name,
            product: r.name || r.title || item.name,
            pack: r.size || item.pack,
            pence: Math.round(price < 100 ? price * 100 : price),
            regularPence: Math.round(price < 100 ? price * 100 : price),
            discountPct: null,
            source: 'UK Supermarkets Product Pricing (RapidAPI)',
            sourceType: 'live',
            asOf: today(),
            isEstimate: false,
          });
        }
        const sample = await sampleAdapter.pricesForItem(item, opts);
        return sample.map((s) => byChain.get(s.chain) ?? s);
      } catch {
        return sampleAdapter.pricesForItem(item, opts);
      }
    },
    discounts: sampleAdapter.discounts,
  };
}

let activeAdapter = sampleAdapter;
export function setPriceAdapter(adapter) {
  activeAdapter = adapter;
}
export function getPriceAdapter() {
  return activeAdapter;
}

function fallbackPrices(name) {
  // No catalogue match: a flat estimate, labelled as such.
  return CHAINS.map((chain) => ({
    chain: chain.key,
    chainName: chain.name,
    product: name,
    pack: 'typical pack',
    pence: roundPrice(150 * chain.index),
    regularPence: roundPrice(150 * chain.index),
    discountPct: null,
    source: 'Scran fallback estimate',
    sourceType: 'fallback',
    asOf: SAMPLE_DATASET.asOf,
    isEstimate: true,
  }));
}

// getPrices(product): prices at every chain for one ingredient or product name.
export async function getPrices(name, opts) {
  const item = matchCatalogue(name);
  if (!item) return { item: null, query: name, prices: fallbackPrices(name) };
  const prices = await activeAdapter.pricesForItem(item, opts);
  return { item: { key: item.key, name: item.name, category: item.category, pack: item.pack }, query: name, prices };
}

// getDiscounts(chain): agreed contract between B and C.
// Input: chain key ('tesco'). Output: [{ product, pack, pence, regularPence, discountPct, chain, source, asOf, isEstimate }]
export async function getDiscounts(chain, opts) {
  return activeAdapter.discounts(chain, opts);
}

export { CHAINS };
