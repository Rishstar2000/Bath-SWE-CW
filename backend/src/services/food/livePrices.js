// Live shelf prices from the "UK Supermarket Prices" API on RapidAPI (D2, D6).
//
// The free plan allows 50 calls a month, and one call is one search at one shop. So Scran never
// calls the API while a student waits. A background refresh spends a small, counted share of the
// monthly allowance on the ingredients people actually have in their plans, and stores each answer
// in api_cache. The price adapter then reads those stored prices, and any item or shop without a
// fresh live price keeps its labelled sample price.
import { many, one } from '../../db/index.js';
import { dbCache } from '../../lib/cache.js';
import { CATALOGUE, chainByKey, getCatalogueItem, matchCatalogue, normaliseName } from './catalogue.js';

export const LIVE_HOST = 'uk-supermarket-prices-tesco-sainsburys-asda-morrisons.p.rapidapi.com';
export const LIVE_SOURCE = 'UK Supermarket Prices API (RapidAPI)';
// Shops the API covers, fastest first. Tesco and Asda often take 10 to 30 seconds.
export const LIVE_CHAINS = ['aldi', 'sainsburys', 'morrisons', 'lidl', 'tesco', 'asda'];
export const LIVE_PREFIX = 'live:v1:';
const FRESH_DAYS = 14; // refresh a price after two weeks
const KEEP_DAYS = 45; // show a live price for up to 45 days, with its date
const DEFAULT_MONTHLY_CALLS = 45; // free plan is 50; keep a margin for manual checks

export const liveKey = (chain, itemKey) => `${LIVE_PREFIX}${chain}:${itemKey}`;
const usageKey = (d = new Date()) => `rapid:usage:${d.toISOString().slice(0, 7)}`;

export function liveConfigured() {
  return Boolean(process.env.RAPIDAPI_KEY);
}

export function monthlyBudget() {
  const n = Number(process.env.RAPIDAPI_MONTHLY_CALLS);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_MONTHLY_CALLS;
}

export async function usage() {
  const row = await dbCache.get(usageKey(), 40 * 24 * 3600);
  const used = row?.calls ?? 0;
  return { month: usageKey().slice(-7), used, budget: monthlyBudget(), left: Math.max(0, monthlyBudget() - used) };
}

async function countCall() {
  const u = await usage();
  await dbCache.set(usageKey(), { calls: u.used + 1 });
}

// ---------- Matching a search result to a catalogue item ----------

const NOT_THE_INGREDIENT = /\b(crisps?|cakes?|biscuits?|muffins?|juice|smoothie|sauce|soup|ready meal|flavou?r(ed)?|pizza|pie|sandwich|wrap|snack|seasoning|stock cube|cat|dog|baby food|candle)\b/;

function packGrams(text) {
  const t = normaliseName(text || '').replace(/(\d) (\d)/g, '$1.$2'); // "0 5 kg" after normalising "0.5 kg"
  const m = t.match(/(\d+(?:\.\d+)?) ?(kg|g|l|ml|litres?|pints?)\b/);
  if (!m) return null;
  const n = Number(m[1]);
  if (m[2].startsWith('pint')) return n * 568;
  return m[2] === 'kg' || m[2] === 'l' || m[2].startsWith('litre') ? n * 1000 : n;
}

// Score how well a product name fits an item: it must contain one of the item's aliases as whole
// words, and must not be a different product that merely mentions it ("onion rings", "tomato soup").
export function matchScore(item, product) {
  const name = ` ${normaliseName(product.name || '')} `;
  const alias = item.aliases.filter((a) => name.includes(` ${a} `)).sort((a, b) => b.length - a.length)[0];
  if (!alias) return 0;
  if (NOT_THE_INGREDIENT.test(name) && !item.aliases.some((a) => NOT_THE_INGREDIENT.test(` ${a} `))) return 0;
  // Scran's own matcher must file the product under the same item: "Egg Noodles" is noodles, not eggs.
  const filed = matchCatalogue(product.name || '');
  if (filed && filed.key !== item.key) return 0;
  let score = 10;
  // The item's own name beats its looser aliases: thighs before drumsticks.
  if (name.includes(` ${normaliseName(item.name)} `) || name.includes(` ${item.aliases[0]} `)) score += 4;
  // Long-life and tinned versions are second choices for fresh items.
  if (/\b(uht|long life|tinned|in water|frozen|dried)\b/.test(name) && !/\b(uht|tinned|frozen|dried)\b/.test(normaliseName(item.name))) score -= 5;
  // Fewer extra words means a plainer product: "Carrots 1kg" beats "Carrot and swede mash".
  score -= Math.min(8, name.trim().split(' ').length - alias.split(' ').length);
  const want = packGrams(item.pack);
  const got = packGrams(product.packageSize || product.name);
  if (want && got) score += Math.max(0, 6 - Math.abs(Math.log2(got / want)) * 4);
  return score;
}

const toPence = (pounds) => (Number.isFinite(Number(pounds)) && Number(pounds) > 0 ? Math.round(Number(pounds) * 100) : null);

// The best plain match, and among equally good ones the cheapest.
export function pickBest(item, results) {
  const scored = results
    .map((r) => ({ r, score: matchScore(item, r), pence: toPence(r.price) }))
    .filter((x) => x.score > 0 && x.pence && x.r.isAvailable !== false);
  if (!scored.length) return null;
  const top = Math.max(...scored.map((x) => x.score));
  // In-stock first, then cheapest. An out-of-stock match is kept (FR-5.1 shows it) only when
  // nothing comparable is in stock.
  const out = (x) => (x.r.isInStock === false ? 1 : 0);
  const best = scored.filter((x) => x.score >= top - 2).sort((a, b) => out(a) - out(b) || a.pence - b.pence)[0];
  const r = best.r;
  const was = toPence(r.wasPrice);
  return {
    product: r.name,
    pack: r.packageSize || null,
    pence: best.pence,
    regularPence: was && was > best.pence ? was : best.pence,
    discountPct: was && was > best.pence ? Math.round((1 - best.pence / was) * 100) : null,
    promotion: r.promotion || null,
    unitPriceText: r.unitPriceText || null,
    url: r.url || null,
    // Stock, where the shop gives it (Sainsbury's, Morrisons, Lidl): true, false or unknown.
    inStock: r.isInStock ?? r.isAvailable ?? null,
    scrapedAt: r.scrapedAt || new Date().toISOString(),
  };
}

// ---------- Calling the API ----------

export async function searchShop(chain, query, { fetchImpl = fetch, key = process.env.RAPIDAPI_KEY, limit = 20 } = {}) {
  const url = `https://${LIVE_HOST}/grocery-uk/search?store=${encodeURIComponent(chain)}&query=${encodeURIComponent(query)}&limit=${limit}`;
  const res = await fetchImpl(url, {
    headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': LIVE_HOST },
    signal: AbortSignal.timeout(chain === 'tesco' || chain === 'asda' ? 25000 : 15000),
  });
  if (!res.ok) throw Object.assign(new Error(`Price API answered ${res.status}`), { status: res.status });
  const json = await res.json();
  return Array.isArray(json?.results) ? json.results : [];
}

// Look up one item at one shop, store the answer, and count the call against the monthly budget.
export async function fetchLivePrice(itemKey, chain, opts = {}) {
  const item = getCatalogueItem(itemKey);
  if (!item || !LIVE_CHAINS.includes(chain)) throw new Error('Unknown item or shop');
  const u = await usage();
  if (u.left <= 0) return { itemKey, chain, status: 'budget', message: `This month's ${u.budget} live price checks are used up.` };
  await countCall();
  let results;
  try {
    results = await searchShop(chain, item.name, opts);
  } catch (e) {
    return { itemKey, chain, status: 'failed', message: e.message, httpStatus: e.status ?? null };
  }
  const candidates = results.slice(0, 20).map(({ name, packageSize, price, wasPrice, promotion, unitPriceText, url, isAvailable, isInStock, scrapedAt }) => ({ name, packageSize, price, wasPrice, promotion, unitPriceText, url, isAvailable, isInStock, scrapedAt }));
  const best = pickBest(item, results);
  if (!best) {
    // Remember the miss so the refresh doesn't spend another call on it straight away.
    await dbCache.set(liveKey(chain, itemKey), { miss: true, checkedAt: new Date().toISOString(), candidates });
    return { itemKey, chain, status: 'no-match', results: results.length };
  }
  await dbCache.set(liveKey(chain, itemKey), { ...best, candidates });
  liveTable = null;
  return { itemKey, chain, status: 'ok', price: best };
}

// ---------- Choosing what to refresh ----------

// Ingredients that appear in the most current plans, then everyday staples.
const STAPLES = ['onion', 'potato', 'carrot', 'pasta', 'rice', 'chicken-thigh', 'beef-mince', 'milk', 'eggs', 'tinned-tomatoes', 'bread', 'cheddar'];

// The caller passes loadRecipes, so this service never imports the domain layer above it.
async function demandedItems(loadRecipes) {
  const rows = await many(`SELECT data FROM meal_plans WHERE week_start >= (current_date - 7)`).catch(() => []);
  const recipes = rows.length ? await loadRecipes().catch(() => []) : [];
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const counts = new Map();
  for (const r of rows) {
    const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    for (const id of data?.recipeIds ?? []) {
      for (const ing of byId.get(id)?.ingredients ?? []) {
        const k = matchCatalogue(ing.name)?.key;
        if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return [...new Set([...ranked, ...STAPLES])].filter((k) => getCatalogueItem(k));
}

async function checkedAt(chain, itemKey) {
  const row = await one('SELECT fetched_at FROM api_cache WHERE key = $1', [liveKey(chain, itemKey)]);
  return row ? new Date(row.fetched_at).getTime() : 0;
}

// Spend up to `max` calls on the stalest prices for the most-needed items. Shops are visited in
// LIVE_CHAINS order, so each item gets a live price at the quick shops first.
export async function refreshLivePrices({ max = 1, chains = process.env.RAPIDAPI_CHAINS?.split(',') ?? LIVE_CHAINS, loadRecipes = async () => [], ...opts } = {}) {
  if (!liveConfigured()) return { skipped: 'No RAPIDAPI_KEY set', results: [] };
  const items = await demandedItems(loadRecipes);
  const staleBefore = Date.now() - FRESH_DAYS * 864e5;
  const targets = [];
  for (const chain of chains) {
    for (const itemKey of items) {
      const at = await checkedAt(chain, itemKey);
      if (at < staleBefore) targets.push({ chain, itemKey, at });
    }
    if (targets.length >= max * 4) break;
  }
  targets.sort((a, b) => a.at - b.at);
  const results = [];
  for (const t of targets.slice(0, max)) {
    const r = await fetchLivePrice(t.itemKey, t.chain, opts);
    results.push(r);
    // Out of allowance, a refused key or a rate limit: stop rather than burn more calls.
    if (r.status === 'budget' || [401, 403, 429].includes(r.httpStatus)) break;
  }
  return { results, usage: await usage() };
}

// ---------- Reading stored prices (no network) ----------

let liveTable = null;
let liveTableAt = 0;

// Every stored live price, keyed `${chain}:${itemKey}`, re-read at most once a minute.
export async function loadLiveTable() {
  if (liveTable && Date.now() - liveTableAt < 60_000) return liveTable;
  const rows = await many('SELECT key, data, fetched_at FROM api_cache WHERE key LIKE $1', [`${LIVE_PREFIX}%`]).catch(() => []);
  const keepAfter = Date.now() - KEEP_DAYS * 864e5;
  const table = new Map();
  for (const r of rows) {
    const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    if (!data || data.miss || new Date(r.fetched_at).getTime() < keepAfter) continue;
    table.set(r.key.slice(LIVE_PREFIX.length), data);
  }
  liveTable = table;
  liveTableAt = Date.now();
  return table;
}

export function resetLiveTable() {
  liveTable = null;
}

// A stored live price in the same shape as every other price (D2: source, date, estimate flag).
export function toPrice(chainKey, itemKey, live) {
  const chain = chainByKey(chainKey);
  return {
    itemKey,
    chain: chainKey,
    chainName: chain?.name ?? chainKey,
    product: live.product,
    pack: live.pack,
    pence: live.pence,
    regularPence: live.regularPence,
    discountPct: live.discountPct,
    promotion: live.promotion,
    unitPriceText: live.unitPriceText,
    url: live.url,
    inStock: live.inStock ?? null,
    source: `${chain?.name ?? chainKey} website, via ${LIVE_SOURCE}`,
    sourceType: 'live',
    asOf: String(live.scrapedAt).slice(0, 10),
    isEstimate: false,
  };
}

export async function liveCoverage() {
  const table = await loadLiveTable();
  const byChain = {};
  for (const k of table.keys()) {
    const c = k.split(':')[0];
    byChain[c] = (byChain[c] ?? 0) + 1;
  }
  return { items: table.size, catalogue: CATALOGUE.length, byChain };
}
