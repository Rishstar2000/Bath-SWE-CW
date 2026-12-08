// Routes for the second round of requirements: nutrition (FR-1.1/1.2), scanning (FR-3.2),
// shop mixes and multi-stop routes (FR-4.2), deals near you (FR-4.4), meal feedback and households.
import { Router } from 'express';
import { z } from 'zod';
import { many, one, query } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { today } from '../lib/dates.js';
import { HttpError, parse } from '../lib/http.js';
import { dbCache } from '../lib/cache.js';
import { matchCatalogue } from '../services/food/catalogue.js';
import { getProduct } from '../services/food/openFoodFacts.js';
import { getDiscounts } from '../services/food/prices.js';
import { parseReceipt } from '../services/food/receipt.js';
import { recipeNutrition } from '../services/food/nutrition.js';
import { normalisePrefs, shopMixes } from '../services/food/shopMix.js';
import { distanceMetres, findNearbyStores } from '../services/location/stores.js';
import { getMultiRoute } from '../services/location/route.js';
import { currentPlan, shoppingList } from '../domain/plan.js';
import { getProfile } from '../domain/profile.js';
import { getRecipe } from '../domain/recipes.js';
import { nutritionSummary, saveTargets } from '../domain/nutrition.js';
import { feedbackFor, setFeedback } from '../domain/feedback.js';
import { createHousehold, getHousehold, joinHousehold, leaveHousehold } from '../domain/household.js';

export const features = Router();
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const coord = (v, name, min, max) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `Invalid ${name}`);
  return n;
};
const latLng = (q) => ({ lat: coord(q.lat, 'latitude', -90, 90), lng: coord(q.lng, 'longitude', -180, 180) });

// ---------- Nutrition (FR-1.1, FR-1.2) ----------
features.get('/nutrition', requireAuth, h(async (req, res) => {
  res.json(await nutritionSummary(req.userId, await currentPlan(req.userId)));
}));

const target = (min, max, label) => z.number().int(`${label} must be a whole number`).min(min, `${label} must be at least ${min}`).max(max, `${label} must be at most ${max}`).nullable();
features.put('/me/nutrition-targets', requireAuth, h(async (req, res) => {
  const b = parse(z.object({ kcal: target(1000, 5000, 'Calories'), protein: target(20, 300, 'Protein'), fibre: target(5, 80, 'Fibre') }), req.body);
  res.json({ targets: await saveTargets(req.userId, b) });
}));

features.get('/recipes/:id/nutrition', requireAuth, h(async (req, res) => {
  const recipe = await getRecipe(req.params.id);
  if (!recipe) throw new HttpError(404, 'Recipe not found');
  res.json({ nutrition: recipeNutrition(recipe) });
}));

// ---------- Meal feedback ----------
features.get('/feedback', requireAuth, h(async (req, res) => res.json(await feedbackFor(req.userId))));
features.put('/recipes/:id/feedback', requireAuth, h(async (req, res) => {
  const { liked } = parse(z.object({ liked: z.boolean().nullable() }), req.body);
  if (!(await getRecipe(req.params.id))) throw new HttpError(404, 'Recipe not found');
  res.json({ recipeId: req.params.id, liked: await setFeedback(req.userId, req.params.id, liked) });
}));

// ---------- Scanning (FR-3.2) ----------
features.get('/products/barcode/:code', requireAuth, h(async (req, res) => {
  const code = String(req.params.code).replace(/\D/g, '');
  if (code.length < 8 || code.length > 14) throw new HttpError(400, 'A barcode has 8 to 14 digits');
  // A product's details don't change, so a found barcode is kept for 30 days: rescans are instant
  // and still work when Open Food Facts is slow.
  const cacheKey = `off:product:v1:${code}`;
  let product = await dbCache.get(cacheKey, 30 * 24 * 3600).catch(() => null);
  try {
    if (!product) {
      product = await getProduct(code);
      if (product) await dbCache.set(cacheKey, product).catch(() => {});
    }
  } catch (e) {
    console.warn('barcode lookup failed', code, e.message);
    throw new HttpError(503, 'Open Food Facts isn\u2019t answering right now. Try again in a minute, or add the item by name.');
  }
  if (!product) throw new HttpError(404, 'Open Food Facts doesn’t know that barcode. Add the item by name instead.');
  const profile = await getProfile(req.userId);
  const item = matchCatalogue(product.name) ?? matchCatalogue(`${product.brand ?? ''} ${product.name}`);
  res.json({
    product,
    category: item?.category ?? 'other',
    catalogueName: item?.name ?? null,
    flagged: product.allergens.filter((a) => profile.allergies.includes(a)),
  });
}));

features.post('/inventory/receipt', requireAuth, h(async (req, res) => {
  const { text } = parse(z.object({ text: z.string().min(3, 'The receipt looks empty').max(20000) }), req.body);
  res.json(parseReceipt(text, today()));
}));

// ---------- Shop mixes and multi-stop routes (FR-4.2) ----------
const prefsSchema = z.object({
  rank: z.array(z.enum(['price', 'shops', 'distance'])).length(3).optional(),
  maxShops: z.union([z.literal(1), z.literal(2)]).optional(),
  travel: z.enum(['walk', 'bus', 'bike']).optional(),
  farePence: z.number().int().min(0).max(1000).optional(),
});

async function routePrefs(userId) {
  const row = await one('SELECT route_prefs FROM profiles WHERE user_id = $1', [userId]);
  return normalisePrefs(row?.route_prefs ?? {});
}

features.get('/me/route-prefs', requireAuth, h(async (req, res) => res.json({ prefs: await routePrefs(req.userId) })));
features.put('/me/route-prefs', requireAuth, h(async (req, res) => {
  const prefs = normalisePrefs(parse(prefsSchema, req.body));
  await query(
    `INSERT INTO profiles (user_id, route_prefs) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET route_prefs = $2, updated_at = now()`,
    [req.userId, JSON.stringify(prefs)],
  );
  res.json({ prefs });
}));

features.get('/shopping-list/options', requireAuth, h(async (req, res) => {
  const home = latLng(req.query);
  const list = await shoppingList(req.userId);
  if (!list) throw new HttpError(404, 'Plan your week first');
  const items = list.items.filter((i) => !i.have && !i.bought);
  let stores;
  try {
    ({ stores } = await findNearbyStores(home.lat, home.lng, { radius: 3000, cache: dbCache }));
  } catch {
    throw new HttpError(503, 'The map data service is busy. Try again in a minute.');
  }
  const prefs = await routePrefs(req.userId);
  res.json({ ...shopMixes({ items, stores, home, prefs }), itemsLeft: items.length });
}));

features.get('/stores/route/multi', requireAuth, h(async (req, res) => {
  const from = { lat: coord(req.query.fromLat, 'latitude', -90, 90), lng: coord(req.query.fromLng, 'longitude', -180, 180) };
  const stops = String(req.query.stops || '').split(';').filter(Boolean).map((p) => {
    const [lat, lng] = p.split(',');
    return { lat: coord(lat, 'stop latitude', -90, 90), lng: coord(lng, 'stop longitude', -180, 180) };
  });
  if (stops.length < 1 || stops.length > 3) throw new HttpError(400, 'Give one to three stops');
  const mode = ['foot', 'bike', 'car'].includes(req.query.mode) ? req.query.mode : 'foot';
  try {
    res.json({ route: await getMultiRoute([from, ...stops], { mode }) });
  } catch {
    throw new HttpError(503, 'Could not get a route right now. Try again in a minute.');
  }
}));

// ---------- Deals near you (FR-4.4) ----------
// The phone asks this as it moves (only while the app is open and the user turned it on). It
// answers with deals at shops within 400 m on things still on this week's list. Location is used
// for this one answer and never stored.
features.get('/deals/nearby', requireAuth, h(async (req, res) => {
  const here = latLng(req.query);
  const list = await shoppingList(req.userId);
  if (!list) return res.json({ shops: [] });
  const wanted = new Set(list.items.filter((i) => !i.have && !i.bought).map((i) => i.key));
  let stores = [];
  try {
    ({ stores } = await findNearbyStores(here.lat, here.lng, { radius: 800, cache: dbCache }));
  } catch {
    return res.json({ shops: [], unavailable: true });
  }
  const close = stores.filter((s) => s.chain).map((s) => ({ ...s, distanceMetres: distanceMetres(here, s) })).filter((s) => s.distanceMetres <= 400);
  const shops = [];
  for (const s of close) {
    const deals = (await getDiscounts(s.chain))
      .filter((d) => wanted.has(d.itemKey))
      .map((d) => ({ itemKey: d.itemKey, name: d.product, pence: d.pence, regularPence: d.regularPence, discountPct: d.discountPct, live: d.sourceType === 'live' }));
    if (deals.length) shops.push({ id: s.id, name: s.name, chain: s.chain, chainName: s.chainName, distanceMetres: s.distanceMetres, deals: deals.slice(0, 5) });
  }
  shops.sort((a, b) => a.distanceMetres - b.distanceMetres);
  res.json({ shops: shops.slice(0, 3) });
}));

// ---------- Households ----------
features.get('/household', requireAuth, h(async (req, res) => res.json({ household: await getHousehold(req.userId) })));
features.post('/household', requireAuth, h(async (req, res) => {
  const { name } = parse(z.object({ name: z.string().trim().min(1, 'Give your household a name').max(40) }), req.body);
  res.status(201).json({ household: await createHousehold(req.userId, name) });
}));
features.post('/household/join', requireAuth, h(async (req, res) => {
  const { code } = parse(z.object({ code: z.string().trim().min(4, 'Enter the code').max(12) }), req.body);
  res.json({ household: await joinHousehold(req.userId, code) });
}));
features.delete('/household', requireAuth, h(async (req, res) => {
  await leaveHousehold(req.userId);
  res.status(204).end();
}));

// Data export additions (D3): everything stored for these features.
export async function exportExtras(userId) {
  const [mealLog, feedback, household] = await Promise.all([
    many('SELECT eaten_on, slot, name, kcal, protein, carbs, fat, fibre FROM meal_log WHERE user_id = $1 ORDER BY eaten_on', [userId]),
    many('SELECT recipe_id, liked, updated_at FROM recipe_feedback WHERE user_id = $1', [userId]),
    getHousehold(userId),
  ]);
  return { mealLog, recipeFeedback: feedback, household: household ? { name: household.name, members: household.members.length } : null };
}
