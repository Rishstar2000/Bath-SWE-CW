// The team's API contract (docs/API_CONTRACT.md in Bath-SWE-CW), served next to Scran's own routes
// so a client written against either one works. Pure renames are rewritten to the matching
// Scran route; endpoints whose JSON shape differs get a thin handler that reuses the same domain code.
import { Router } from 'express';
import { z } from 'zod';
import { many, query } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { today } from '../lib/dates.js';
import { HttpError, parse } from '../lib/http.js';
import { dbCache } from '../lib/cache.js';
import { ALLERGEN_KEYS, DIET_KEYS } from '../services/food/allergens.js';
import { findNearbyStores } from '../services/location/stores.js';
import { getRoute } from '../services/location/route.js';
import { getExpiringItems } from '../services/notifications/expiry.js';
import { addSpending, budgetSummary } from '../domain/budget.js';
import { getProfile, saveHealth } from '../domain/profile.js';
import { shoppingList } from '../domain/plan.js';

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Same request, same response: only the path differs.
const RENAMES = {
  'POST /auth/register': '/auth/signup',
  'DELETE /me': '/profile',
  'GET /products/search': '/food/products',
  'GET /discounts': '/food/discounts',
};

export function contractRenames(req, _res, next) {
  const to = RENAMES[`${req.method} ${req.path}`];
  if (to) {
    const q = req.url.indexOf('?');
    req.url = to + (q >= 0 ? req.url.slice(q) : '');
  }
  if (req.method === 'GET' && req.path === '/prices' && req.query.productId && !req.query.item) {
    req.url = `/food/prices?item=${encodeURIComponent(String(req.query.productId))}`;
  }
  next();
}

export const contract = Router();

const userOut = (p) => ({ id: p.id, email: p.email, name: p.name, createdAt: p.createdAt ?? null });

contract.get('/me', requireAuth, h(async (req, res) => res.json(userOut(await getProfile(req.userId)))));

contract.get('/me/health-profile', requireAuth, h(async (req, res) => {
  const p = await getProfile(req.userId);
  if (!p.healthConsentAt) throw new HttpError(404, 'No health profile saved');
  res.json({ allergies: p.allergies, dietaryPreferences: p.diet && p.diet !== 'none' ? [p.diet] : [], consentGivenAt: p.healthConsentAt });
}));

contract.put('/me/health-profile', requireAuth, h(async (req, res) => {
  const b = parse(
    z.object({
      allergies: z.array(z.enum(ALLERGEN_KEYS)).default([]),
      dietaryPreferences: z.array(z.enum(DIET_KEYS)).max(1, 'Choose one diet').default([]),
      consent: z.literal(true, { errorMap: () => ({ message: 'Consent is needed to store diet and allergy data' }) }),
    }),
    req.body,
  );
  await saveHealth(req.userId, { allergies: b.allergies, diet: b.dietaryPreferences[0] ?? null, consent: true });
  const p = await getProfile(req.userId);
  res.json({ allergies: p.allergies, dietaryPreferences: p.diet && p.diet !== 'none' ? [p.diet] : [], consentGivenAt: p.healthConsentAt });
}));

const summaryOut = (s) => ({ amountPence: s.weeklyLimitPence, spentPence: s.spentPence, remainingPence: s.remainingPence, period: 'WEEKLY', startDate: s.weekStart });

contract.get('/budget/summary', requireAuth, h(async (req, res) => res.json(summaryOut(await budgetSummary(req.userId)))));

contract.get('/transactions', requireAuth, h(async (req, res) => {
  const rows = await many('SELECT id, amount_pence, description, created_at FROM spending WHERE user_id = $1 ORDER BY spent_on DESC, created_at DESC', [req.userId]);
  res.json(rows.map((r) => ({ id: r.id, amountPence: Number(r.amount_pence), description: r.description, createdAt: r.created_at })));
}));

const txSchema = z.object({ amountPence: z.number().int('Use whole pence').positive().max(100000), description: z.string().trim().min(1).max(120) });

contract.post('/transactions', requireAuth, h(async (req, res) => {
  const b = parse(txSchema, req.body);
  const e = await addSpending(req.userId, b);
  res.status(201).json({ id: e.id, amountPence: e.amountPence, description: e.description, createdAt: e.createdAt ?? new Date().toISOString() });
}));

contract.post('/shopping-list/generate', requireAuth, h(async (req, res) => {
  const list = await shoppingList(req.userId);
  if (!list) throw new HttpError(404, 'Make a plan first');
  const toBuy = list.items.filter((i) => !i.have && !i.bought);
  res.json({
    items: toBuy.map((i) => ({
      name: i.pack ? `${i.name} ${i.pack}` : i.name,
      quantity: 1,
      chain: i.price?.chainName ?? list.chainName,
      pricePence: i.price?.pence ?? null,
      source: i.price?.source ?? null,
      retrievedAt: i.price?.asOf ?? null,
      isEstimate: i.price?.isEstimate ?? true,
    })),
    totalPence: list.totalPence,
    budgetRemainingPence: list.budgetPence,
    withinBudget: !list.overBudget,
    skippedInInventory: list.items.filter((i) => i.have).map((i) => i.inventoryName ?? i.name),
    excluded: list.excluded.map((e) => ({ name: e.name, reason: 'ALLERGEN' })),
  });
}));

contract.post('/shopping-list/mark-bought', requireAuth, h(async (req, res) => {
  const b = parse(z.object({ totalPence: z.number().int().positive().max(100000), description: z.string().trim().min(1).max(120) }), req.body);
  const e = await addSpending(req.userId, { amountPence: b.totalPence, description: b.description });
  res.status(201).json({ id: e.id, amountPence: e.amountPence, description: e.description, createdAt: e.createdAt ?? new Date().toISOString() });
}));

contract.get('/route', requireAuth, h(async (req, res) => {
  const from = { lat: Number(req.query.fromLat), lng: Number(req.query.fromLng) };
  if (!Number.isFinite(from.lat) || !Number.isFinite(from.lng)) throw new HttpError(400, 'Give fromLat and fromLng');
  const storeId = String(req.query.storeId || '');
  // Stores come from OpenStreetMap, so look the id up in the nearby search around the start point.
  const { stores } = await findNearbyStores(from.lat, from.lng, { radius: 5000, cache: dbCache });
  const store = stores.find((s) => s.id === storeId);
  if (!store) throw new HttpError(404, 'Store not found near that point');
  const r = await getRoute(from, { lat: store.lat, lng: store.lng }, { mode: 'foot' });
  res.json({ distanceMetres: r.distanceMetres, durationSeconds: r.durationSeconds, polyline: r.geometry });
}));

// Expo push tokens (the native app). Stored with the web push subscriptions, keyed by token.
contract.post('/notifications/device', requireAuth, h(async (req, res) => {
  const { pushToken } = parse(z.object({ pushToken: z.string().min(10).max(300) }), req.body);
  await query(
    `INSERT INTO push_subscriptions (endpoint, user_id, keys) VALUES ($1,$2,$3)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id`,
    [pushToken, req.userId, JSON.stringify({ type: 'expo' })],
  );
  res.status(204).end();
}));

// The contract's dashboard fields, merged into Scran's richer /dashboard response.
export const contractBudget = summaryOut;
export function contractDashboardFields(summary, inventory, day) {
  return { expiringItems: getExpiringItems(inventory, day, 2) };
}
