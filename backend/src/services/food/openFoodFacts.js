// Open Food Facts: UK product data, allergens and nutrition. Free, no key; asks for a descriptive User-Agent.
// Search is rate limited (about 10 requests a minute), so every result is cached.
import { allergensFromOffTags } from './allergens.js';
import { normaliseName } from './catalogue.js';

const UA = 'Scran/1.0 (University of Bath CM22007 student project)';
const BASE = 'https://world.openfoodfacts.org';

function toProduct(p) {
  const n = p.nutriments || {};
  return {
    code: p.code,
    name: p.product_name || p.generic_name || 'Unnamed product',
    brand: (Array.isArray(p.brands) ? p.brands[0] : (p.brands || '').split(',')[0])?.replace(/^xx:/, '').trim() || null,
    quantity: p.quantity || null,
    image: p.image_front_small_url || p.image_small_url || null,
    allergens: allergensFromOffTags([...(p.allergens_tags || []), ...(p.traces_tags || [])]),
    containsAllergens: allergensFromOffTags(p.allergens_tags || []),
    mayContain: allergensFromOffTags(p.traces_tags || []),
    allergenDataComplete: !(p.states_tags || []).includes('en:ingredients-to-be-completed'),
    vegan: tagStatus(p.ingredients_analysis_tags, 'vegan'),
    vegetarian: tagStatus(p.ingredients_analysis_tags, 'vegetarian'),
    nutriscore: p.nutriscore_grade && p.nutriscore_grade !== 'unknown' ? p.nutriscore_grade.toUpperCase() : null,
    kcalPer100g: Number.isFinite(n['energy-kcal_100g']) ? Math.round(n['energy-kcal_100g']) : null,
    proteinPer100g: Number.isFinite(n.proteins_100g) ? Math.round(n.proteins_100g * 10) / 10 : null,
    allergensKnown: true,
    source: 'Open Food Facts',
    url: p.code ? `${BASE}/product/${p.code}` : null,
  };
}

function tagStatus(tags = [], kind) {
  if (tags.includes(`en:${kind}`)) return true;
  if (tags.includes(`en:non-${kind}`)) return false;
  return null;
}

const FIELDS = 'code,product_name,generic_name,brands,quantity,image_front_small_url,image_small_url,allergens_tags,traces_tags,ingredients_analysis_tags,nutriscore_grade,nutriments,states_tags';
const SEARCH = 'https://search.openfoodfacts.org/search';
const PRODUCT = 'https://world.openfoodfacts.org/api/v2/product';

// Search (search-a-licious) finds codes; allergen tags come from the product endpoint.
export async function searchProducts(query, { fetchImpl = fetch, cache, limit = 6 } = {}) {
  const key = `off:search:v3:${normaliseName(query)}`;
  if (cache) {
    const hit = await cache.get(key, 7 * 24 * 3600);
    if (hit) return hit;
  }
  const url = `${SEARCH}?q=${encodeURIComponent(query)}&page_size=${limit}&fields=code,product_name,brands,quantity`;
  const res = await fetchImpl(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Open Food Facts search returned ${res.status}`);
  const json = await res.json();
  const hits = (json.hits || []).filter((h) => h.code && h.product_name);
  const details = await Promise.allSettled(hits.map((h) => getProduct(h.code, { fetchImpl })));
  const products = hits.map((h, i) => {
    const d = details[i];
    if (d.status === 'fulfilled' && d.value) return d.value;
    // Product details didn't load (rate limit or timeout): keep the hit, with allergens
    // marked unknown rather than "none", so nothing downstream treats it as safe.
    return { ...toProduct(h), allergens: [], allergensKnown: false, allergenDataComplete: false };
  });
  // Cache only complete answers. An empty or partial result is retried next time.
  if (cache && products.length && products.every((p) => p.allergensKnown !== false)) await cache.set(key, products);
  return products;
}

// null means Open Food Facts doesn't have the product; a thrown error means it didn't answer.
export async function getProduct(code, { fetchImpl = fetch, retries = 1 } = {}) {
  let res;
  try {
    res = await fetchImpl(`${PRODUCT}/${encodeURIComponent(code)}.json?fields=${FIELDS}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) {
    if (retries > 0) return getProduct(code, { fetchImpl, retries: retries - 1 });
    throw Object.assign(new Error(`Open Food Facts did not answer (${e.name})`), { status: 503 });
  }
  if (res.status === 404) return null;
  if (!res.ok) {
    if (retries > 0 && res.status >= 500) return getProduct(code, { fetchImpl, retries: retries - 1 });
    throw Object.assign(new Error(`Open Food Facts answered ${res.status}`), { status: 503 });
  }
  const json = await res.json();
  return json.status === 1 && json.product?.product_name ? toProduct({ ...json.product, code }) : null;
}

// Allergen lookup for a generic ingredient. Union over the top matches, so a single product
// without an allergen does not mark the ingredient safe (conservative). Needs 2+ products with data.
export async function lookupIngredientAllergens(name, opts) {
  const products = await searchProducts(name, opts);
  const withData = products.filter((p) => p.allergenDataComplete).slice(0, 5);
  if (withData.length < 2) return { allergens: [], status: 'unknown', source: 'Open Food Facts (too few products)' };
  const set = new Set();
  withData.forEach((p) => p.allergens.forEach((a) => set.add(a)));
  return { allergens: [...set].sort(), status: 'known', source: 'Open Food Facts' };
}
