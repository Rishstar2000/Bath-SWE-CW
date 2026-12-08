import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getDb, query, resetDbForTests } from '../src/db/index.js';

const app = createApp();
const users = {};
const as = (who) => ({ Authorization: `Bearer ${users[who]}` });

beforeAll(async () => {
  await resetDbForTests();
  await getDb();
  for (const [who, email] of [['sam', 'sam@example.com'], ['jo', 'jo@example.com']]) {
    const res = await request(app).post('/api/auth/signup').send({ name: who === 'sam' ? 'Sam' : 'Jo', email, password: 'correct-horse' });
    users[who] = res.body.token;
  }
  await query(
    `INSERT INTO recipes (id, name, category, area, thumb, instructions, ingredients, source) VALUES ('t1', 'Test chilli', 'Beef', 'Mexican', null, 'Cook.', $1, 'test')`,
    [JSON.stringify([{ name: 'Beef mince', measure: '500g' }, { name: 'Kidney beans', measure: '1 tin' }, { name: 'Onion', measure: '1' }])],
  );
});
afterAll(resetDbForTests);

describe('nutrition targets and summary (FR-1.1, FR-1.2)', () => {
  it('starts on UK reference intakes', async () => {
    const res = await request(app).get('/api/nutrition').set(as('sam'));
    expect(res.status).toBe(200);
    expect(res.body.targets).toMatchObject({ kcal: 2000, protein: 50, fibre: 30, custom: false });
    expect(res.body.history).toHaveLength(6);
    expect(res.body.isEstimate).toBe(true);
  });
  it('saves targets and rejects silly ones', async () => {
    expect((await request(app).put('/api/me/nutrition-targets').set(as('sam')).send({ kcal: 50, protein: null, fibre: null })).status).toBe(400);
    const ok = await request(app).put('/api/me/nutrition-targets').set(as('sam')).send({ kcal: 2400, protein: 90, fibre: null });
    expect(ok.body.targets).toMatchObject({ kcal: 2400, protein: 90, fibre: 30, custom: true });
  });
  it('estimates a recipe per serving', async () => {
    const res = await request(app).get('/api/recipes/t1/nutrition').set(as('sam'));
    expect(res.body.nutrition.perServing.kcal).toBeGreaterThan(200);
    expect(res.body.nutrition.coverage).toBe(1);
  });
});

describe('meal feedback', () => {
  it('records a like, a dislike and clearing it', async () => {
    await request(app).put('/api/recipes/t1/feedback').set(as('sam')).send({ liked: false });
    expect((await request(app).get('/api/feedback').set(as('sam'))).body.disliked).toEqual(['t1']);
    await request(app).put('/api/recipes/t1/feedback').set(as('sam')).send({ liked: null });
    expect((await request(app).get('/api/feedback').set(as('sam'))).body).toEqual({ liked: [], disliked: [] });
  });
  it('404s for an unknown recipe', async () => {
    expect((await request(app).put('/api/recipes/nope/feedback').set(as('sam')).send({ liked: true })).status).toBe(404);
  });
});

describe('scanning (FR-3.2)', () => {
  it('reads a receipt', async () => {
    const res = await request(app).post('/api/inventory/receipt').set(as('sam')).send({ text: 'SS MILK 4PT 1.45\nCARROTS 1KG 0.75\nTOTAL 2.20' });
    expect(res.body.items.map((i) => i.itemKey).sort()).toEqual(['carrot', 'milk']);
    expect(res.body.totalPence).toBe(220);
  });
  it('rejects a barcode that is too short', async () => {
    expect((await request(app).get('/api/products/barcode/123').set(as('sam'))).status).toBe(400);
  });
  it('stores the price and source of a pantry item', async () => {
    const res = await request(app).post('/api/inventory/batch').set(as('sam')).send({ items: [{ name: 'Carrots', pricePence: 75, source: 'receipt' }] });
    expect(res.body.items[0]).toMatchObject({ pricePence: 75, source: 'receipt', shared: false });
  });
});

describe('households', () => {
  let code;
  it('creates a household with a join code', async () => {
    const res = await request(app).post('/api/household').set(as('sam')).send({ name: 'Flat 4' });
    expect(res.status).toBe(201);
    code = res.body.household.code;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
  });
  it('refuses a wrong code and accepts the right one', async () => {
    expect((await request(app).post('/api/household/join').set(as('jo')).send({ code: 'ZZZZZZ' })).status).toBe(404);
    const res = await request(app).post('/api/household/join').set(as('jo')).send({ code: code.toLowerCase() });
    expect(res.body.household.members.map((m) => m.name)).toEqual(['Sam', 'Jo']);
  });
  it('lets a member leave', async () => {
    expect((await request(app).delete('/api/household').set(as('jo'))).status).toBe(204);
    expect((await request(app).get('/api/household').set(as('jo'))).body.household).toBeNull();
  });
});

describe('shop mixes and deals (FR-4.2, FR-4.4)', () => {
  it('saves route preferences', async () => {
    const res = await request(app).put('/api/me/route-prefs').set(as('sam')).send({ rank: ['distance', 'price', 'shops'], maxShops: 1, travel: 'bus' });
    expect(res.body.prefs).toEqual({ rank: ['distance', 'price', 'shops'], maxShops: 1, travel: 'bus', farePence: 200 });
  });
  it('needs a plan before comparing shops', async () => {
    expect((await request(app).get('/api/shopping-list/options?lat=51.38&lng=-2.36').set(as('sam'))).status).toBe(404);
  });
  it('has no nearby deals without a plan', async () => {
    expect((await request(app).get('/api/deals/nearby?lat=51.38&lng=-2.36').set(as('sam'))).body).toEqual({ shops: [] });
  });
  it('validates multi-stop routes', async () => {
    expect((await request(app).get('/api/stores/route/multi?fromLat=51.38&fromLng=-2.36&stops=').set(as('sam'))).status).toBe(400);
  });
});

describe('data export covers the new data (D3)', () => {
  it('includes the meal log, feedback and household', async () => {
    const res = await request(app).get('/api/profile/export').set(as('sam'));
    expect(res.body).toHaveProperty('mealLog');
    expect(res.body).toHaveProperty('recipeFeedback');
    expect(res.body.household).toMatchObject({ name: 'Flat 4', members: 1 });
  });
});
