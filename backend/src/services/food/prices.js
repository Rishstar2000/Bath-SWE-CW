// Price Source Adapter (D2, D6). The planner and shopping list only ever call this module.
// Every price it returns carries: source, sourceType ('sample' | 'live' | 'fallback'), asOf date and isEstimate.
// Live prices (RapidAPI) replace sample ones by changing only the adapter choice in app.js.
import crypto from 'node:crypto';
import { CATALOGUE, CHAINS, SAMPLE_DATASET, chainByKey, matchCatalogue } from './catalogue.js';
import { isoWeekKey } from '../../lib/dates.js';
import { liveConfigured, liveCoverage, loadLiveTable, refreshLivePrices, toPrice, usage } from './livePrices.js';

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

// Live adapter: stored shelf prices from the UK Supermarket Prices API (see livePrices.js) laid
// over the sample prices. It never calls the network itself, so a shopping list stays fast (D4)
// and works within the free plan. Shops and items without a fresh live price keep their sample
// price and its "estimate" label.
export function liveAdapter({ load = loadLiveTable } = {}) {
  return {
    name: 'live',
    async pricesForItem(item, opts) {
      const [sample, table] = await Promise.all([sampleAdapter.pricesForItem(item, opts), load()]);
      return sample.map((s) => {
        const live = table.get(`${s.chain}:${item.key}`);
        return live ? toPrice(s.chain, item.key, live) : s;
      });
    },
    async discounts(chainKey, opts) {
      const [sample, table] = await Promise.all([sampleAdapter.discounts(chainKey, opts), load()]);
      const out = new Map(sample.map((d) => [d.itemKey, d]));
      for (const item of CATALOGUE) {
        const live = table.get(`${chainKey}:${item.key}`);
        if (!live) continue;
        // A live price replaces the simulated offer: a real reduction, or no deal at all.
        if (live.discountPct) out.set(item.key, toPrice(chainKey, item.key, live));
        else out.delete(item.key);
      }
      return [...out.values()];
    },
  };
}

let activeAdapter = sampleAdapter;
export function setPriceAdapter(adapter) {
  activeAdapter = adapter;
}
export function getPriceAdapter() {
  return activeAdapter;
}

// D6: everything outside pricing goes through these three calls, so no caller knows which
// source is behind the adapter. Switching to live prices is configuration only.
export function useConfiguredPriceSource() {
  if (liveConfigured()) setPriceAdapter(liveAdapter());
}

// Where prices come from right now (D2): live coverage and this month's allowance, or sample only.
export async function priceSourceStatus() {
  if (!liveConfigured()) return { live: false, sample: SAMPLE_DATASET };
  const [coverage, u] = await Promise.all([liveCoverage(), usage()]);
  return { live: true, sample: SAMPLE_DATASET, coverage, usage: u };
}

// Spend up to `max` calls refreshing the stalest prices. loadRecipes comes from the caller.
export function refreshPrices(opts) {
  return refreshLivePrices(opts);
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
