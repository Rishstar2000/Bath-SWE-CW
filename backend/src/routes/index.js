// API contract. Prices in pence (integers), dates ISO 8601, JSON camelCase.
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { many, one, query, getDb } from '../db/index.js';
import { requireAuth, signToken } from '../lib/auth.js';
import { addDays, isIsoDate, today } from '../lib/dates.js';
import { HttpError, errorBody, parse } from '../lib/http.js';
import { dbCache } from '../lib/cache.js';
import { ALLERGENS, ALLERGEN_KEYS, DIETS, DIET_KEYS } from '../services/food/allergens.js';
import { CHAINS, SAMPLE_DATASET, SHELF_LIFE_DAYS, matchCatalogue } from '../services/food/catalogue.js';
import { getDiscounts, getPrices } from '../services/food/prices.js';
import { liveConfigured, liveCoverage, refreshLivePrices, usage as liveUsage } from '../services/food/livePrices.js';
import { searchProducts } from '../services/food/openFoodFacts.js';
import { findNearbyStores } from '../services/location/stores.js';
import { getRoute } from '../services/location/route.js';
import { expiryStatus, getExpiringItems } from '../services/notifications/expiry.js';
import { pushConfigured, sendNotification } from '../services/notifications/push.js';
import { addSpending, budgetSummary, deleteSpending } from '../domain/budget.js';
import { listInventory, rowToItem } from '../domain/inventory.js';
import { getProfile, saveHealth } from '../domain/profile.js';
import { createPlan, currentPlan, markBought, markCooked, shoppingList, swapRecipe, syncCost, unmarkCooked } from '../domain/plan.js';
import { getRecipe, loadRecipes, makeLookup } from '../domain/recipes.js';
import { recipeAllergens } from '../services/food/allergens.js';
import { checkUser, runDailyCheck } from '../domain/daily.js';
import { contract, contractBudget, contractDashboardFields, contractRenames } from './contract.js';
import { exportExtras, features } from './features.js';

export const api = Router();

// The team contract's renamed paths, then its reshaped endpoints (see routes/contract.js).
api.use(contractRenames);
api.use(contract);
api.use(features);

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- Health and reference data ----------
api.get('/health', h(async (_req, res) => {
  const db = await getDb();
  res.json({ ok: true, db: db.engine, persistent: db.persistent, push: pushConfigured(), today: today() });
}));

api.get('/meta', (_req, res) => {
  res.json({ allergens: ALLERGENS, diets: DIETS, chains: CHAINS.map(({ key, name }) => ({ key, name })), priceDataset: SAMPLE_DATASET });
});

// Where prices come from right now (D2): how many items have a live shelf price, and how much of
// this month's free API allowance is left.
api.get('/prices/status', h(async (_req, res) => {
  if (!liveConfigured()) return res.json({ live: false, sample: SAMPLE_DATASET });
  const [coverage, u] = await Promise.all([liveCoverage(), liveUsage()]);
  res.json({ live: true, sample: SAMPLE_DATASET, coverage, usage: u });
}));

// ---------- Auth ----------
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: errorBody(429, 'Too many attempts. Wait 15 minutes and try again.') });

const signupSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(8, 'Use at least 8 characters').max(200),
});

api.post('/auth/signup', loginLimiter, h(async (req, res) => {
  const body = parse(signupSchema, req.body);
  const exists = await one('SELECT id FROM users WHERE email = $1', [body.email]);
  if (exists) throw new HttpError(409, 'An account with that email already exists. Log in instead.');
  const hash = await bcrypt.hash(body.password, 10);
  const user = await one('INSERT INTO users (email, password_hash, name) VALUES ($1,$2,$3) RETURNING id, email, name', [body.email, hash, body.name]);
  await query('INSERT INTO profiles (user_id) VALUES ($1)', [user.id]);
  res.status(201).json({ token: signToken(user), user: await getProfile(user.id) });
}));

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address'), password: z.string().min(1, 'Enter your password') });

api.post('/auth/login', loginLimiter, h(async (req, res) => {
  const body = parse(loginSchema, req.body);
  const user = await one('SELECT id, email, password_hash FROM users WHERE email = $1', [body.email]);
  const ok = user && (await bcrypt.compare(body.password, user.password_hash));
  if (!ok) throw new HttpError(401, 'That email and password do not match');
  res.json({ token: signToken(user), user: await getProfile(user.id) });
}));

api.get('/auth/me', requireAuth, h(async (req, res) => {
  const profile = await getProfile(req.userId);
  if (!profile) throw new HttpError(401, 'Your account no longer exists');
  res.json({ user: profile });
}));

// ---------- Profile (health data isolated + encrypted) ----------
const profileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  weeklyBudgetPence: z.number().int().min(500, 'Set at least £5').max(100000).optional(),
  shoppingTripsPerWeek: z.number().int().min(1).max(7).optional(),
  mealsPerDay: z.number().int().min(1).max(3).optional(),
  preferredChain: z.enum(CHAINS.map((c) => c.key)).nullable().optional(),
  cookOnceEatTwice: z.boolean().optional(),
  diet: z.enum(DIET_KEYS).optional(),
  allergies: z.array(z.enum(ALLERGEN_KEYS)).max(14).optional(),
  healthConsent: z.boolean().optional(),
});

api.get('/profile', requireAuth, h(async (req, res) => res.json({ profile: await getProfile(req.userId) })));

api.put('/profile', requireAuth, h(async (req, res) => {
  const body = parse(profileSchema, req.body);
  const current = await getProfile(req.userId);
  if (body.name) await query('UPDATE users SET name = $2 WHERE id = $1', [req.userId, body.name]);
  const next = { ...current, ...body };
  await query(
    `UPDATE profiles SET weekly_budget_pence = $2, shopping_trips_per_week = $3, meals_per_day = $4, preferred_chain = $5,
     cook_once_eat_twice = $6, updated_at = now() WHERE user_id = $1`,
    [req.userId, next.weeklyBudgetPence, next.shoppingTripsPerWeek, next.mealsPerDay, next.preferredChain, next.cookOnceEatTwice],
  );
  const touchesHealth = 'diet' in body || 'allergies' in body || 'healthConsent' in body;
  if (touchesHealth) {
    const consent = body.healthConsent ?? current.healthConsent;
    const hasHealth = (next.diet && next.diet !== 'none') || next.allergies.length > 0;
    if (hasHealth && !consent) throw new HttpError(400, 'To save allergies or a diet, agree to Scran storing them', { healthConsent: 'Consent is needed to store health data' });
    await saveHealth(req.userId, { diet: next.diet, allergies: next.allergies, consent });
  }
  res.json({ profile: await getProfile(req.userId) });
}));

// Data rights (D3): export everything, delete everything.
api.get('/profile/export', requireAuth, h(async (req, res) => {
  const id = req.userId;
  const [profile, inventory, spending, plans, notifications] = await Promise.all([
    getProfile(id),
    listInventory(id),
    many('SELECT amount_pence, description, chain, spent_on FROM spending WHERE user_id = $1', [id]),
    many('SELECT week_start, data FROM meal_plans WHERE user_id = $1', [id]),
    many('SELECT kind, title, body, created_at FROM notifications WHERE user_id = $1', [id]),
  ]);
  res.set('Content-Disposition', 'attachment; filename="scran-data.json"');
  res.json({ exportedAt: new Date().toISOString(), profile, inventory, spending, mealPlans: plans, notifications, ...(await exportExtras(id)) });
}));

api.delete('/profile', requireAuth, h(async (req, res) => {
  await query('DELETE FROM users WHERE id = $1', [req.userId]);
  res.status(204).end();
}));

// ---------- Inventory (expiry dates live only here) ----------
const itemSchema = z.object({
  name: z.string().trim().min(1, 'Enter an item name').max(80),
  quantity: z.number().positive('Quantity must be more than 0').max(10000).default(1),
  unit: z.string().trim().max(20).default('item'),
  category: z.string().trim().max(30).default('other'),
  expiryDate: z.string().refine(isIsoDate, 'Use a date like 2026-12-07').nullable().optional(),
  pricePence: z.number().int('Use whole pence').min(0).max(100000).nullable().optional(),
  source: z.enum(['manual', 'barcode', 'receipt', 'list', 'staples']).optional(),
  shared: z.boolean().optional(),
});

function withStatus(item) {
  return { ...item, ...expiryStatus(item.expiryDate, today()) };
}

api.get('/inventory', requireAuth, h(async (req, res) => {
  res.json({ items: (await listInventory(req.userId)).map(withStatus) });
}));

api.get('/inventory/expiring', requireAuth, h(async (req, res) => {
  const days = Math.min(30, Math.max(0, Number(req.query.days ?? 7)));
  res.json({ items: getExpiringItems(await listInventory(req.userId), today(), days) });
}));

api.post('/inventory', requireAuth, h(async (req, res) => {
  const b = parse(itemSchema, req.body);
  const row = await one(
    'INSERT INTO inventory_items (user_id, name, quantity, unit, category, expiry_date, price_pence, source, shared) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
    [req.userId, b.name, b.quantity, b.unit, b.category === 'other' ? (matchCatalogue(b.name)?.category ?? 'other') : b.category, b.expiryDate ?? null, b.pricePence ?? null, b.source ?? 'manual', b.shared ?? false],
  );
  res.status(201).json({ item: withStatus(rowToItem(row)) });
}));

// Several items at once (onboarding's "what's in your kitchen"). Missing use-by dates are
// estimated from the catalogue's typical shelf life, so a quick tap still drives expiry alerts.
api.post('/inventory/batch', requireAuth, h(async (req, res) => {
  const { items } = parse(z.object({ items: z.array(itemSchema).min(1).max(60) }), req.body);
  const out = [];
  for (const b of items) {
    const cat = b.category === 'other' ? (matchCatalogue(b.name)?.category ?? 'other') : b.category;
    const days = SHELF_LIFE_DAYS[cat];
    const expiry = b.expiryDate !== undefined ? b.expiryDate : days ? addDays(today(), days) : null;
    const row = await one(
      'INSERT INTO inventory_items (user_id, name, quantity, unit, category, expiry_date, price_pence, source, shared) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
      [req.userId, b.name, b.quantity, b.unit, cat, expiry, b.pricePence ?? null, b.source ?? 'staples', b.shared ?? false],
    );
    out.push(withStatus(rowToItem(row)));
  }
  res.status(201).json({ items: out });
}));

api.patch('/inventory/:id', requireAuth, h(async (req, res) => {
  const b = parse(itemSchema.partial(), req.body);
  const cur = await one('SELECT * FROM inventory_items WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  if (!cur) throw new HttpError(404, 'Item not found');
  const n = { ...rowToItem(cur), ...b };
  const row = await one(
    'UPDATE inventory_items SET name=$3, quantity=$4, unit=$5, category=$6, expiry_date=$7, price_pence=$8, shared=$9 WHERE id=$1 AND user_id=$2 RETURNING *',
    [req.params.id, req.userId, n.name, n.quantity, n.unit, n.category, n.expiryDate ?? null, n.pricePence ?? null, n.shared ?? false],
  );
  res.json({ item: withStatus(rowToItem(row)) });
}));

api.delete('/inventory/:id', requireAuth, h(async (req, res) => {
  const r = await query('DELETE FROM inventory_items WHERE id = $1 AND user_id = $2 RETURNING id', [req.params.id, req.userId]);
  if (!r.rows.length) throw new HttpError(404, 'Item not found');
  res.status(204).end();
}));

// ---------- Budget (the one place that writes spending) ----------
api.get('/budget', requireAuth, h(async (req, res) => res.json(await budgetSummary(req.userId))));

api.put('/budget', requireAuth, h(async (req, res) => {
  const { weeklyLimitPence } = parse(z.object({ weeklyLimitPence: z.number().int().min(500, 'Set at least £5').max(100000) }), req.body);
  await query('UPDATE profiles SET weekly_budget_pence = $2 WHERE user_id = $1', [req.userId, weeklyLimitPence]);
  res.json(await budgetSummary(req.userId));
}));

const spendSchema = z.object({
  amountPence: z.number().int().positive('Enter an amount').max(100000),
  description: z.string().trim().min(1, 'Say what it was for').max(120),
  chain: z.string().max(30).nullable().optional(),
  date: z.string().refine(isIsoDate, 'Use a date like 2026-12-07').optional(),
});

api.post('/budget/spending', requireAuth, h(async (req, res) => {
  const b = parse(spendSchema, req.body);
  const entry = await addSpending(req.userId, b);
  res.status(201).json({ entry, budget: await budgetSummary(req.userId) });
}));

api.delete('/budget/spending/:id', requireAuth, h(async (req, res) => {
  if (!(await deleteSpending(req.userId, req.params.id))) throw new HttpError(404, 'Entry not found');
  res.json(await budgetSummary(req.userId));
}));

// ---------- Food data (Person B's module) ----------
api.get('/food/products', requireAuth, h(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ products: [] });
  try {
    res.json({ products: await searchProducts(q, { cache: dbCache }), source: 'Open Food Facts' });
  } catch {
    throw new HttpError(503, 'Open Food Facts is not responding. Add the item by hand for now.');
  }
}));

api.get('/food/prices', requireAuth, h(async (req, res) => {
  const item = String(req.query.item || '').trim();
  if (!item) throw new HttpError(400, 'Name an item');
  res.json(await getPrices(item));
}));

api.get('/food/discounts', requireAuth, h(async (req, res) => {
  const chains = String(req.query.chains || req.query.chain || '').split(',').filter(Boolean);
  const out = {};
  for (const c of chains.slice(0, 9)) out[c] = await getDiscounts(c);
  res.json({ discounts: out });
}));

// ---------- Recipes, plan, shopping list ----------
api.get('/recipes/:id', requireAuth, h(async (req, res) => {
  const recipe = await getRecipe(req.params.id);
  if (!recipe) throw new HttpError(404, 'Recipe not found');
  const profile = await getProfile(req.userId);
  const { lookup } = await makeLookup();
  const summary = recipeAllergens(recipe, lookup);
  const ingredients = recipe.ingredients.map((i) => {
    const info = lookup(i.name);
    return { ...i, allergens: info.allergens, verified: info.status === 'known', flagged: info.allergens.some((a) => profile.allergies.includes(a)) };
  });
  res.json({ recipe: { ...recipe, ingredients, ...summary } });
}));

api.get('/plan', requireAuth, h(async (req, res) => {
  const plan = await currentPlan(req.userId);
  res.json({ plan: plan && !plan.stale ? { ...plan, ...(await syncCost(req.userId, plan)) } : plan });
}));

api.post('/plan', requireAuth, h(async (req, res) => {
  const { seed } = parse(z.object({ seed: z.number().int().optional() }), req.body);
  res.status(201).json({ plan: await createPlan(req.userId, { seed }) });
}));

api.post('/plan/swap', requireAuth, h(async (req, res) => {
  const { recipeId } = parse(z.object({ recipeId: z.string().min(1) }), req.body);
  const plan = await swapRecipe(req.userId, recipeId);
  if (!plan) throw new HttpError(404, 'Make a plan first');
  res.json({ plan });
}));

api.post('/plan/cooked', requireAuth, h(async (req, res) => {
  const { recipeId, undo } = parse(z.object({ recipeId: z.string().min(1), undo: z.boolean().optional() }), req.body);
  const result = undo ? await unmarkCooked(req.userId, recipeId) : await markCooked(req.userId, recipeId);
  if (!result) throw new HttpError(404, 'Make a plan first');
  res.json(result);
}));

api.get('/shopping-list', requireAuth, h(async (req, res) => {
  const chain = req.query.chain ? String(req.query.chain) : undefined;
  res.json({ list: await shoppingList(req.userId, { chain }) });
}));

api.post('/shopping-list/bought', requireAuth, h(async (req, res) => {
  const b = parse(z.object({ itemKeys: z.array(z.string()).min(1, 'Pick at least one item'), chain: z.string().optional() }), req.body);
  const list = await markBought(req.userId, b);
  if (!list) throw new HttpError(404, 'Make a plan first');
  res.json({ list, budget: await budgetSummary(req.userId) });
}));

// ---------- Location (Person C's module) ----------
const coord = (v, name, min, max) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `Invalid ${name}`);
  return n;
};

api.get('/stores/nearby', requireAuth, h(async (req, res) => {
  const lat = coord(req.query.lat, 'latitude', -90, 90);
  const lng = coord(req.query.lng, 'longitude', -180, 180);
  const radius = Math.min(5000, Math.max(500, Number(req.query.radius) || 2500));
  try {
    res.json(await findNearbyStores(lat, lng, { radius, cache: dbCache }));
  } catch {
    throw new HttpError(503, 'The map data service is busy. Try again in a minute.');
  }
}));

api.get('/stores/route', requireAuth, h(async (req, res) => {
  const from = { lat: coord(req.query.fromLat, 'latitude', -90, 90), lng: coord(req.query.fromLng, 'longitude', -180, 180) };
  const to = { lat: coord(req.query.toLat, 'latitude', -90, 90), lng: coord(req.query.toLng, 'longitude', -180, 180) };
  const mode = ['foot', 'bike', 'car'].includes(req.query.mode) ? req.query.mode : 'foot';
  try {
    res.json({ route: await getRoute(from, to, { mode }) });
  } catch {
    throw new HttpError(503, 'Could not get a route right now. Try again in a minute.');
  }
}));

// ---------- Notifications ----------
api.get('/notifications', requireAuth, h(async (req, res) => {
  const rows = await many('SELECT id, kind, title, body, created_at, read_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [req.userId]);
  res.json({
    notifications: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, createdAt: r.created_at, read: Boolean(r.read_at) })),
    unread: rows.filter((r) => !r.read_at).length,
  });
}));

api.post('/notifications/read', requireAuth, h(async (req, res) => {
  await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.userId]);
  res.json({ ok: true });
}));

api.get('/notifications/vapid', (_req, res) => {
  res.json({ publicKey: pushConfigured() ? process.env.VAPID_PUBLIC_KEY : null });
});

const subSchema = z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) });

api.post('/notifications/subscribe', requireAuth, h(async (req, res) => {
  const s = parse(subSchema, req.body);
  await query(
    `INSERT INTO push_subscriptions (endpoint, user_id, keys) VALUES ($1,$2,$3)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, keys = EXCLUDED.keys`,
    [s.endpoint, req.userId, JSON.stringify(s.keys)],
  );
  res.status(201).json({ ok: true });
}));

api.post('/notifications/unsubscribe', requireAuth, h(async (req, res) => {
  const { endpoint } = parse(z.object({ endpoint: z.string().url() }), req.body);
  await query('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [endpoint, req.userId]);
  res.json({ ok: true });
}));

// Run today's check for the signed-in user now (used by "Check now" and the demo).
api.post('/notifications/check', requireAuth, h(async (req, res) => {
  const results = await checkUser(req.userId);
  res.json({ created: results.filter((r) => r.created).length, pushed: results.reduce((s, r) => s + r.pushed, 0) });
}));

api.post('/notifications/test', requireAuth, h(async (req, res) => {
  const r = await sendNotification(req.userId, { kind: 'test', title: 'Notifications are on', body: 'Scran will tell you two days before food expires.', dedupeKey: `test:${Date.now()}` });
  res.json(r);
}));

// ---------- Scheduled job (Vercel Cron calls this daily with CRON_SECRET) ----------
api.get('/cron/daily', h(async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.get('authorization') !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorised');
  const daily = await runDailyCheck();
  // A small daily share of the monthly live-price allowance (free plan: 50 calls a month).
  const prices = await refreshLivePrices({ max: Number(process.env.RAPIDAPI_DAILY_CALLS ?? 1) }).catch((e) => ({ error: e.message }));
  res.json({ ...daily, prices });
}));

// Manual top-up of live prices (same secret). ?max= calls to spend, at most 3 per request (the function has 30 seconds).
api.post('/cron/prices', h(async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.get('authorization') !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorised');
  const max = Math.min(3, Math.max(1, Number(req.query.max) || 1));
  res.json(await refreshLivePrices({ max }));
}));

// ---------- Dashboard ----------
api.get('/dashboard', requireAuth, h(async (req, res) => {
  const [profile, budget, inventory, plan, unread] = await Promise.all([
    getProfile(req.userId),
    budgetSummary(req.userId),
    listInventory(req.userId),
    currentPlan(req.userId),
    one('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [req.userId]),
  ]);
  const t = today();
  const expiringThisWeek = getExpiringItems(inventory, t, 7);
  const todays = plan && !plan.stale ? plan.days.find((d) => d.date === t) ?? null : null;
  // What's left to buy, so Today can point at the next step of the week.
  const list = plan && !plan.stale ? await shoppingList(req.userId) : null;
  const toBuy = list ? list.items.filter((i) => !i.have && !i.bought) : [];
  res.json({
    shopping: list ? { toBuy: toBuy.length, remainingPence: list.remainingToBuyPence, chainName: list.chainName } : null,
    name: profile.name,
    today: t,
    budget: { ...contractBudget(budget), weeklyLimitPence: budget.weeklyLimitPence, spentPence: budget.spentPence, remainingPence: budget.remainingPence, weekStart: budget.weekStart, weekEnd: budget.weekEnd, history: budget.history },
    expiringThisWeek,
    pantryCount: inventory.length,
    todayMeals: todays?.meals ?? [],
    hasPlan: Boolean(plan && !plan.stale),
    planCostPence: plan && !plan.stale ? list?.totalPence ?? plan.estimatedCostPence : null,
    unreadNotifications: unread?.n ?? 0,
    preferredChain: profile.preferredChain,
    weekEndsOn: addDays(budget.weekStart, 6),
    // Contract fields: budget.amountPence/period/startDate and expiringItems (2 days, D7).
    ...contractDashboardFields(budget, inventory, t),
  });
}));

// Warm the recipe cache (used once after deploy).
api.post('/recipes/warm', requireAuth, h(async (_req, res) => res.json({ recipes: (await loadRecipes()).length })));
