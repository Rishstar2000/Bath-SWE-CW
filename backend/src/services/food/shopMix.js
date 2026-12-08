// Shop mixes (FR-4.2, AT-02C). Pure. Compares doing the week's shop at one store against
// splitting it between two, counting the travel as well as the shelf prices. The user ranks
// three goals (cheapest overall, fewest shops, shortest trip) and the ranking weights the score.
import { distanceMetres } from '../location/stores.js';

export const DEFAULT_PREFS = { rank: ['price', 'shops', 'distance'], maxShops: 2, travel: 'walk', farePence: 0 };
const WEIGHTS = [0.6, 0.3, 0.1];
const DETOUR = 1.3; // streets are longer than a straight line
const WALK_KMH = 4.8;
const MINUTES_PER_SHOP = 15;

export function normalisePrefs(p = {}) {
  const rank = Array.isArray(p.rank) && p.rank.length === 3 && ['price', 'shops', 'distance'].every((k) => p.rank.includes(k)) ? p.rank : DEFAULT_PREFS.rank;
  const maxShops = p.maxShops === 1 ? 1 : 2;
  const travel = ['walk', 'bus', 'bike'].includes(p.travel) ? p.travel : 'walk';
  const farePence = Number.isInteger(p.farePence) && p.farePence >= 0 && p.farePence <= 1000 ? p.farePence : travel === 'bus' ? 200 : 0;
  return { rank, maxShops, travel, farePence };
}

function tripMetres(home, stops) {
  const pts = [home, ...stops, home];
  let m = 0;
  for (let i = 1; i < pts.length; i += 1) m += distanceMetres(pts[i - 1], pts[i]);
  return Math.round(m * DETOUR);
}

/**
 * @param {object} a
 * @param {{key:string,name:string,prices:{chain:string,pence:number,sourceType:string}[]}[]} a.items  what's left to buy
 * @param {{id:string,chain:string|null,name:string,lat:number,lng:number}[]} a.stores  nearby shops
 * @param {{lat:number,lng:number}} a.home
 * @param {object} [a.prefs]
 */
export function shopMixes({ items, stores, home, prefs: rawPrefs }) {
  const prefs = normalisePrefs(rawPrefs);
  // The nearest store of each chain we have prices for.
  const nearest = new Map();
  for (const s of stores) {
    if (!s.chain || !items.some((i) => i.prices.some((p) => p.chain === s.chain))) continue;
    const d = distanceMetres(home, s);
    if (!nearest.has(s.chain) || d < nearest.get(s.chain).d) nearest.set(s.chain, { store: s, d });
  }
  const chains = [...nearest.keys()];
  const priceAt = (i, c) => i.prices.find((p) => p.chain === c);
  const options = [];

  const build = (shopChains) => {
    const stops = shopChains.map((c) => nearest.get(c).store);
    const split = new Map(shopChains.map((c) => [c, []]));
    let goods = 0;
    let live = 0;
    for (const i of items) {
      const best = shopChains.map((c) => ({ c, p: priceAt(i, c) })).filter((x) => x.p).sort((a, b) => a.p.pence - b.p.pence)[0];
      if (!best) continue;
      goods += best.p.pence;
      if (best.p.sourceType === 'live') live += 1;
      split.get(best.c).push({ key: i.key, name: i.name, pence: best.p.pence });
    }
    // A shop that ends up with nothing to buy isn't worth the walk.
    if (shopChains.length > 1 && [...split.values()].some((l) => l.length === 0)) return null;
    const metres = tripMetres(home, stops);
    const speed = prefs.travel === 'bike' ? 15 : WALK_KMH;
    const minutes = Math.round((metres / 1000 / speed) * 60 + MINUTES_PER_SHOP * stops.length);
    const travelPence = prefs.travel === 'bus' ? prefs.farePence * (stops.length + 1) : 0;
    return {
      id: shopChains.join('+'),
      shops: stops.map((s) => ({ id: s.id, chain: s.chain, chainName: s.chainName ?? s.name, name: s.name, lat: s.lat, lng: s.lng, items: split.get(s.chain) })),
      goodsPence: goods,
      travelPence,
      totalPence: goods + travelPence,
      distanceMetres: metres,
      minutes,
      livePrices: live,
      itemCount: items.length,
    };
  };

  for (const c of chains) options.push(build([c]));
  if (prefs.maxShops >= 2) {
    for (let a = 0; a < chains.length; a += 1) for (let b = a + 1; b < chains.length; b += 1) options.push(build([chains[a], chains[b]]));
  }
  const valid = options.filter(Boolean);
  if (!valid.length) return { prefs, options: [] };

  // Score: each goal scaled 0..1 across the options, weighted by the user's ranking. Lower is better.
  const metric = { price: (o) => o.totalPence, shops: (o) => o.shops.length, distance: (o) => o.distanceMetres };
  const range = Object.fromEntries(Object.entries(metric).map(([k, f]) => [k, [Math.min(...valid.map(f)), Math.max(...valid.map(f))]]));
  const scaled = (k, o) => {
    const [lo, hi] = range[k];
    return hi === lo ? 0 : (metric[k](o) - lo) / (hi - lo);
  };
  for (const o of valid) o.score = Math.round(prefs.rank.reduce((s, k, i) => s + WEIGHTS[i] * scaled(k, o), 0) * 1000) / 1000;
  valid.sort((x, y) => x.score - y.score || x.totalPence - y.totalPence);

  // AT-02C: a two-shop mix is only called cheaper if it beats the best single shop *after* travel.
  const bestSingle = valid.filter((o) => o.shops.length === 1).sort((x, y) => x.totalPence - y.totalPence)[0];
  for (const o of valid) {
    o.savingVsBestSinglePence = bestSingle && o.shops.length > 1 ? bestSingle.totalPence - o.totalPence : 0;
    o.cheaperThanOneShop = o.savingVsBestSinglePence > 0;
  }
  return { prefs, options: valid.slice(0, 6), bestSingle: bestSingle?.id ?? null };
}
