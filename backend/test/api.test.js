import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getDb, one, resetDbForTests } from '../src/db/index.js';

const app = createApp();
let token;
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  await resetDbForTests();
  await getDb();
});
afterAll(resetDbForTests);

describe('auth', () => {
  it('signs up a new user', async () => {
    const res = await request(app).post('/api/auth/signup').send({ name: 'Alex', email: 'alex@example.com', password: 'correct-horse' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: 'Alex', email: 'alex@example.com', weeklyBudgetPence: 4000 });
    token = res.body.token;
  });
  it('rejects a duplicate email', async () => {
    const res = await request(app).post('/api/auth/signup').send({ name: 'Alex', email: 'ALEX@example.com', password: 'correct-horse' });
    expect(res.status).toBe(409);
  });
  it('rejects a short password with a field message', async () => {
    const res = await request(app).post('/api/auth/signup').send({ name: 'B', email: 'b@example.com', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.password).toMatch(/8 characters/);
  });
  it('logs in with the right password only', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: 'alex@example.com', password: 'wrong-password' })).status).toBe(401);
    const ok = await request(app).post('/api/auth/login').send({ email: 'alex@example.com', password: 'correct-horse' });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTruthy();
  });
  it('protects private endpoints', async () => {
    expect((await request(app).get('/api/inventory')).status).toBe(401);
    expect((await request(app).get('/api/inventory').set('Authorization', 'Bearer nonsense')).status).toBe(401);
  });
});

describe('inventory', () => {
  let id;
  it('adds an item with an expiry date', async () => {
    const res = await request(app).post('/api/inventory').set(auth()).send({ name: 'Milk', quantity: 2, unit: 'pints', expiryDate: '2030-01-01' });
    expect(res.status).toBe(201);
    expect(res.body.item).toMatchObject({ name: 'Milk', quantity: 2, expiryDate: '2030-01-01', status: 'fresh' });
    id = res.body.item.id;
  });
  it('rejects a bad date', async () => {
    const res = await request(app).post('/api/inventory').set(auth()).send({ name: 'Milk', expiryDate: '01/01/2030' });
    expect(res.status).toBe(400);
  });
  it('lists, updates and deletes', async () => {
    expect((await request(app).get('/api/inventory').set(auth())).body.items).toHaveLength(1);
    const up = await request(app).patch(`/api/inventory/${id}`).set(auth()).send({ quantity: 1 });
    expect(up.body.item.quantity).toBe(1);
    expect((await request(app).delete(`/api/inventory/${id}`).set(auth())).status).toBe(204);
    expect((await request(app).get('/api/inventory').set(auth())).body.items).toHaveLength(0);
  });
});

describe('budget', () => {
  it('records spending and reports remaining', async () => {
    await request(app).put('/api/budget').set(auth()).send({ weeklyLimitPence: 3000 });
    const res = await request(app).post('/api/budget/spending').set(auth()).send({ amountPence: 1250, description: 'Weekly shop', chain: 'aldi' });
    expect(res.status).toBe(201);
    expect(res.body.budget).toMatchObject({ weeklyLimitPence: 3000, spentPence: 1250, remainingPence: 1750 });
    expect(res.body.budget.history).toHaveLength(8);
  });
});

describe('health data (D3)', () => {
  it('refuses allergies without consent', async () => {
    const res = await request(app).put('/api/profile').set(auth()).send({ allergies: ['peanuts'] });
    expect(res.status).toBe(400);
  });
  it('stores allergies encrypted, in their own table', async () => {
    const res = await request(app).put('/api/profile').set(auth()).send({ allergies: ['peanuts'], diet: 'vegetarian', healthConsent: true });
    expect(res.body.profile).toMatchObject({ allergies: ['peanuts'], diet: 'vegetarian', healthConsent: true });
    const row = await one("SELECT h.data_enc FROM health_profiles h JOIN users u ON u.id = h.user_id WHERE u.email = 'alex@example.com'");
    expect(row.data_enc.startsWith('v1.')).toBe(true);
    expect(row.data_enc).not.toMatch(/peanut|vegetarian/);
  });
  it('exports all data, then deletes the account and every record', async () => {
    const exp = await request(app).get('/api/profile/export').set(auth());
    expect(exp.body.profile.allergies).toEqual(['peanuts']);
    expect((await request(app).delete('/api/profile').set(auth())).status).toBe(204);
    for (const table of ['users', 'profiles', 'health_profiles', 'inventory_items', 'spending']) {
      const n = await one(`SELECT count(*)::int AS n FROM ${table}`);
      expect(n.n, table).toBe(0);
    }
    expect((await request(app).get('/api/auth/me').set(auth())).status).toBe(401);
  });
});
