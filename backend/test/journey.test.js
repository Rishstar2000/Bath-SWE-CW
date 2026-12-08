// A student's whole week through the API, with the outside services faked (see helpers/fakeNet.js):
// profile -> pantry -> plan -> swap -> list -> shop trips -> buy -> cook -> nutrition -> alerts,
// plus a flatmate sharing the pantry. Covers the plan, list, location and notification modules end to end.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { installFakeNet } from './helpers/fakeNet.js';
import { createApp } from '../src/app.js';
import { getDb, resetDbForTests } from '../src/db/index.js';
import { addDaysIso } from './helpers/dates.js';

const net = installFakeNet();
const app = createApp();
const tokens = {};
const as = (who) => ({ Authorization: `Bearer ${tokens[who]}` });
const today = new Date().toISOString().slice(0, 10);
let plan;
let list;

beforeAll(async () => {
  process.env.CRON_SECRET = 'test-secret';
  await resetDbForTests();
  await getDb();
  for (const [who, name] of [['alex', 'Alex'], ['jo', 'Jo']]) {
    const res = await request(app).post('/api/auth/signup').send({ name, email: `${who}@example.com`, password: 'correct-horse' });
    tokens[who] = res.body.token;
  }
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await resetDbForTests();
});

describe('setting up', () => {
  it('saves a budget, shop and allergy with consent', async () => {
    const res = await request(app).put('/api/profile').set(as('alex')).send({ weeklyBudgetPence: 3500, preferredChain: 'aldi', allergies: ['peanuts'], healthConsent: true, cookOnceEatTwice: true });
    expect(res.status).toBe(200);
    expect(res.body.profile).toMatchObject({ weeklyBudgetPence: 3500, preferredChain: 'aldi', allergies: ['peanuts'] });
  });
  it('stocks the pantry, one thing about to go off', async () => {
    const res = await request(app).post('/api/inventory/batch').set(as('alex')).send({
      items: [
        { name: 'Spinach', expiryDate: addDaysIso(today, 1) },
        { name: 'Rice', quantity: 1, unit: 'kg' },
        { name: 'Olive oil' },
      ],
    });
    expect(res.status).toBe(201);
    expect((await request(app).get('/api/inventory/expiring').set(as('alex'))).body.items.map((i) => i.name)).toContain('Spinach');
  });
});

describe('planning the week', () => {
  it('makes a plan in well under 10 seconds (D4)', async () => {
    const t = Date.now();
    const res = await request(app).post('/api/plan').set(as('alex')).send({ seed: 42 });
    expect(res.status).toBe(201);
    expect(Date.now() - t).toBeLessThan(10000);
    plan = res.body.plan;
    expect(plan.days.length).toBe(7);
    expect(plan.recipeIds.length).toBeGreaterThan(2);
  });
  it('reads the plan back with a cost', async () => {
    const res = await request(app).get('/api/plan').set(as('alex'));
    expect(res.body.plan.estimatedCostPence).toBeGreaterThan(0);
  });
  it('shows a recipe with allergens and nutrition', async () => {
    const id = plan.recipeIds[0];
    const r = await request(app).get(`/api/recipes/${id}`).set(as('alex'));
    expect(r.body.recipe.ingredients.length).toBeGreaterThan(0);
    const n = await request(app).get(`/api/recipes/${id}/nutrition`).set(as('alex'));
    expect(n.body.nutrition.perServing.kcal).toBeGreaterThan(0);
  });
  it('swaps a meal for a different one', async () => {
    const out = plan.recipeIds[1];
    const res = await request(app).post('/api/plan/swap').set(as('alex')).send({ recipeId: out });
    expect(res.status).toBe(200);
    expect(res.body.plan.recipeIds).not.toContain(out);
    plan = res.body.plan;
  });
  it('never plans a recipe the student said no to', async () => {
    const no = plan.recipeIds[0];
    await request(app).put(`/api/recipes/${no}/feedback`).set(as('alex')).send({ liked: false });
    const res = await request(app).post('/api/plan').set(as('alex')).send({ seed: 7 });
    expect(res.body.plan.recipeIds).not.toContain(no);
    plan = res.body.plan;
    await request(app).put(`/api/recipes/${no}/feedback`).set(as('alex')).send({ liked: null });
  });
});

describe('shopping', () => {
  it('builds the list without what is already in the pantry', async () => {
    const res = await request(app).get('/api/shopping-list').set(as('alex'));
    list = res.body.list;
    expect(list.items.length).toBeGreaterThan(0);
    expect(list.items.find((i) => i.key === 'rice')?.have ?? true).toBe(true);
    expect(list.totals.length).toBeGreaterThan(3);
    expect(list.chain).toBe('aldi');
  });
  it('prices the same list at another shop', async () => {
    const res = await request(app).get('/api/shopping-list?chain=tesco').set(as('alex'));
    expect(res.body.list.chain).toBe('tesco');
  });
  it('finds shops near home and a walking route', async () => {
    const near = await request(app).get(`/api/stores/nearby?lat=${net.HOME.lat}&lng=${net.HOME.lng}`).set(as('alex'));
    expect(near.status).toBe(200);
    expect(near.body.stores.map((s) => s.chain)).toEqual(expect.arrayContaining(['aldi', 'tesco']));
    const s = near.body.stores[0];
    const route = await request(app).get(`/api/stores/route?fromLat=${net.HOME.lat}&fromLng=${net.HOME.lng}&toLat=${s.lat}&toLng=${s.lng}`).set(as('alex'));
    expect(route.status).toBe(200);
    expect(route.body.route.steps.some((x) => /^Turn left/.test(x.instruction))).toBe(true);
    expect(route.body.route.steps.some((x) => /roundabout/.test(x.instruction))).toBe(true);
  });
  it('compares shop trips, counting travel (FR-4.2, AT-02C)', async () => {
    const res = await request(app).get(`/api/shopping-list/options?lat=${net.HOME.lat}&lng=${net.HOME.lng}`).set(as('alex'));
    expect(res.status).toBe(200);
    expect(res.body.options.length).toBeGreaterThan(1);
    for (const o of res.body.options) expect(o.totalPence).toBe(o.goodsPence + o.travelPence);
    const two = res.body.options.find((o) => o.shops.length === 2);
    const route = await request(app).get(`/api/stores/route/multi?fromLat=${net.HOME.lat}&fromLng=${net.HOME.lng}&stops=${two.shops.map((s) => `${s.lat},${s.lng}`).join(';')}`).set(as('alex'));
    expect(route.body.route.distanceMetres).toBe(1100);
  });
  it('flags deals at a shop within 400 m (FR-4.4)', async () => {
    const res = await request(app).get(`/api/deals/nearby?lat=${net.HOME.lat}&lng=${net.HOME.lng}`).set(as('alex'));
    expect(res.status).toBe(200);
    for (const s of res.body.shops) {
      expect(s.distanceMetres).toBeLessThanOrEqual(400);
      expect(s.deals.length).toBeGreaterThan(0);
    }
  });
  it('marks things bought: spending goes up and the pantry fills', async () => {
    const keys = list.items.filter((i) => !i.have).slice(0, 3).map((i) => i.key);
    const res = await request(app).post('/api/shopping-list/bought').set(as('alex')).send({ itemKeys: keys, chain: 'aldi' });
    expect(res.status).toBe(200);
    expect(res.body.budget.spentPence).toBeGreaterThan(0);
    expect(res.body.list.items.filter((i) => keys.includes(i.key)).every((i) => i.bought)).toBe(true);
    const pantry = await request(app).get('/api/inventory').set(as('alex'));
    expect(pantry.body.items.some((i) => i.source === 'list' && i.pricePence > 0)).toBe(true);
  });
});

describe('cooking and nutrition (FR-1.2)', () => {
  it('logs a cooked meal and its leftovers, and undoes it', async () => {
    const first = plan.days.flatMap((d) => d.meals).find((m) => m.recipeId && !m.leftovers);
    const cooked = await request(app).post('/api/plan/cooked').set(as('alex')).send({ recipeId: first.recipeId });
    expect(cooked.body.error ?? null).toBeNull();
    expect(cooked.status).toBe(200);
    const n = await request(app).get('/api/nutrition').set(as('alex'));
    expect(n.body.thisWeek.meals).toBeGreaterThan(0);
    expect(n.body.planned.length).toBe(7);
    await request(app).post('/api/plan/cooked').set(as('alex')).send({ recipeId: first.recipeId, undo: true });
    expect((await request(app).get('/api/nutrition').set(as('alex'))).body.thisWeek.meals).toBe(0);
    await request(app).post('/api/plan/cooked').set(as('alex')).send({ recipeId: first.recipeId });
  });
  it('rejects cooking a meal that is not in the plan', async () => {
    expect((await request(app).post('/api/plan/cooked').set(as('alex')).send({ recipeId: 'mealdb-1' })).status).toBe(404);
  });
});

describe('expiry alerts (FR-3.3)', () => {
  it('the daily job alerts about food going off and suggests a recipe', async () => {
    // Cooking used the spinach up, so put something else in that goes off tomorrow.
    await request(app).post('/api/inventory').set(as('alex')).send({ name: 'Mushrooms', expiryDate: addDaysIso(today, 1) });
    expect((await request(app).get('/api/cron/daily')).status).toBe(401);
    const res = await request(app).get('/api/cron/daily').set('Authorization', 'Bearer test-secret');
    expect(res.status).toBe(200);
    const n = await request(app).get('/api/notifications').set(as('alex'));
    const alert = n.body.notifications.find((x) => x.kind === 'expiry');
    expect(`${alert.title} ${alert.body}`).toMatch(/mushrooms/i);
    expect(alert.body).toMatch(/Try /);
    expect(n.body.unread).toBeGreaterThan(0);
    await request(app).post('/api/notifications/read').set(as('alex'));
    expect((await request(app).get('/api/notifications').set(as('alex'))).body.unread).toBe(0);
  });
  it('checking again the same day does not repeat the alert', async () => {
    const res = await request(app).post('/api/notifications/check').set(as('alex'));
    expect(res.body.created).toBe(0);
  });
  it('stores and removes a push subscription', async () => {
    const sub = { endpoint: 'https://push.example.com/abc', keys: { p256dh: 'x', auth: 'y' } };
    expect((await request(app).post('/api/notifications/subscribe').set(as('alex')).send(sub)).status).toBe(201);
    expect((await request(app).post('/api/notifications/unsubscribe').set(as('alex')).send({ endpoint: sub.endpoint })).status).toBe(200);
  });
});

describe('sharing a flat', () => {
  it("counts a flatmate's shared items and flags their purchases", async () => {
    const h = await request(app).post('/api/household').set(as('alex')).send({ name: 'Flat 4' });
    await request(app).post('/api/household/join').set(as('jo')).send({ code: h.body.household.code });
    // Jo shares onions and buys something on Alex's list.
    const target = (await request(app).get('/api/shopping-list').set(as('alex'))).body.list.items.find((i) => !i.have && !i.bought);
    await request(app).post('/api/plan').set(as('jo')).send({ seed: 3 });
    await request(app).post('/api/inventory').set(as('jo')).send({ name: target.name, shared: true });
    const after = (await request(app).get('/api/shopping-list').set(as('alex'))).body.list.items.find((i) => i.key === target.key);
    expect(after.have).toBe(true);
    expect(after.sharedBy).toBe('Jo');
  });
  it('a second join while in a household is refused', async () => {
    expect((await request(app).post('/api/household').set(as('jo')).send({ name: 'Another' })).status).toBe(409);
  });
});

describe('dashboard, export and leaving', () => {
  it('the dashboard sums up the week', async () => {
    const res = await request(app).get('/api/dashboard').set(as('alex'));
    expect(res.status).toBe(200);
    expect(res.body.planCostPence).toBeGreaterThan(0);
  });
  it('export includes the meal log', async () => {
    const res = await request(app).get('/api/profile/export').set(as('alex'));
    expect(res.body.mealLog.length).toBeGreaterThan(0);
    expect(res.body.household.members).toBe(2);
  });
  it('deleting the account removes everything', async () => {
    expect((await request(app).delete('/api/profile').set(as('jo'))).status).toBe(204);
    expect((await request(app).get('/api/profile').set(as('jo'))).status).toBe(401);
    const h = await request(app).get('/api/household').set(as('alex'));
    expect(h.body.household.members).toHaveLength(1);
  });
});
