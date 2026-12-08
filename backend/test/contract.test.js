// The team's API contract (Bath-SWE-CW docs/API_CONTRACT.md) served alongside Scran's routes.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getDb, resetDbForTests } from '../src/db/index.js';

const app = createApp();
let token;
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  await resetDbForTests();
  await getDb();
});
afterAll(resetDbForTests);

describe('team API contract', () => {
  it('POST /auth/register returns 201 { token, user } without a password hash', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'sam@bath.ac.uk', password: 'password123', name: 'Sam' });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    token = res.body.token;
  });

  it('errors use { error: { code, message } }', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'sam@bath.ac.uk', password: 'wrong-password' });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: 'UNAUTHORISED', message: expect.any(String) });
    const missing = await request(app).get('/api/nothing-here').set(auth());
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('GET /me returns the User object', async () => {
    const res = await request(app).get('/api/me').set(auth());
    expect(res.body).toMatchObject({ email: 'sam@bath.ac.uk', name: 'Sam' });
    expect(res.body.id).toBeTruthy();
  });

  it('health profile: 404 before, refused without consent, saved with consent', async () => {
    expect((await request(app).get('/api/me/health-profile').set(auth())).status).toBe(404);
    const refused = await request(app).put('/api/me/health-profile').set(auth()).send({ allergies: ['peanuts'], dietaryPreferences: [] });
    expect(refused.status).toBe(400);
    const saved = await request(app).put('/api/me/health-profile').set(auth()).send({ allergies: ['peanuts', 'milk'], dietaryPreferences: ['vegetarian'], consent: true });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ allergies: ['peanuts', 'milk'], dietaryPreferences: ['vegetarian'] });
    expect(saved.body.consentGivenAt).toBeTruthy();
  });

  it('transactions feed the budget summary, in whole pence', async () => {
    const before = await request(app).get('/api/budget/summary').set(auth());
    expect(before.body).toMatchObject({ amountPence: 4000, spentPence: 0, remainingPence: 4000, period: 'WEEKLY' });
    const tx = await request(app).post('/api/transactions').set(auth()).send({ amountPence: 1250, description: 'Shopping list - Tesco' });
    expect(tx.status).toBe(201);
    expect(tx.body).toMatchObject({ amountPence: 1250, description: 'Shopping list - Tesco' });
    expect((await request(app).post('/api/transactions').set(auth()).send({ amountPence: 12.5, description: 'x' })).status).toBe(400);
    const after = await request(app).get('/api/budget/summary').set(auth());
    expect(after.body.remainingPence).toBe(2750);
    const list = await request(app).get('/api/transactions').set(auth());
    expect(list.body).toHaveLength(1);
  });

  it('GET /dashboard has the contract fields', async () => {
    const res = await request(app).get('/api/dashboard').set(auth());
    expect(res.body.budget).toMatchObject({ amountPence: 4000, period: 'WEEKLY', remainingPence: 2750 });
    expect(Array.isArray(res.body.expiringItems)).toBe(true);
  });

  it('POST /notifications/device stores a push token', async () => {
    const res = await request(app).post('/api/notifications/device').set(auth()).send({ pushToken: 'ExponentPushToken[abc123def456]' });
    expect(res.status).toBe(204);
  });

  it('DELETE /me erases the account', async () => {
    expect((await request(app).delete('/api/me').set(auth())).status).toBe(204);
    expect((await request(app).get('/api/me').set(auth())).status).toBe(401);
  });
});
