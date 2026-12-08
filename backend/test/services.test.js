// Live prices against a fake price API, Open Food Facts, and the team's API contract routes.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { installFakeNet } from './helpers/fakeNet.js';
import { createApp } from '../src/app.js';
import { getDb, resetDbForTests } from '../src/db/index.js';
import { fetchLivePrice, liveCoverage, loadLiveTable, refreshLivePrices, resetLiveTable, usage } from '../src/services/food/livePrices.js';
import { liveAdapter } from '../src/services/food/prices.js';
import { getCatalogueItem } from '../src/services/food/catalogue.js';
import { getProduct, lookupIngredientAllergens, searchProducts } from '../src/services/food/openFoodFacts.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// A fake of the RapidAPI price search: answers by query text.
function priceApi({ status = 200 } = {}) {
  const calls = [];
  const fetchImpl = vi.fn(async (url, init) => {
    calls.push({ url: String(url), key: init.headers['x-rapidapi-key'] });
    if (status !== 200) return json({ message: 'nope' }, status);
    const q = new URL(url).searchParams.get('query').toLowerCase();
    const results = {
      onions: [{ name: 'Nature’s Pick Brown Onions 1kg', packageSize: '1kg', price: 0.79, isInStock: true, scrapedAt: '2026-12-08T07:00:00Z' }, { name: 'Cheese & Onion Crisps', price: 1.2 }],
      milk: [{ name: 'Cowbelle Semi Skimmed Milk 4 Pints', packageSize: '2.272L', price: 1.45, wasPrice: 1.55, promotion: 'Price drop', isInStock: false, scrapedAt: '2026-12-08T07:00:00Z' }],
    }[Object.keys({ onions: 1, milk: 1 }).find((k) => q.includes(k.slice(0, 4)))] ?? [{ name: 'Dog Biscuits', price: 2 }];
    return json({ results });
  });
  return { fetchImpl, calls };
}

beforeAll(async () => {
  process.env.RAPIDAPI_KEY = 'test-key-not-real';
  process.env.RAPIDAPI_MONTHLY_CALLS = '5';
  process.env.CRON_SECRET = 'test-secret';
  await resetDbForTests();
  await getDb();
});
afterAll(async () => {
  process.env.RAPIDAPI_KEY = '';
  delete process.env.RAPIDAPI_MONTHLY_CALLS;
  vi.unstubAllGlobals();
  await resetDbForTests();
});

describe('live prices (fake price API)', () => {
  it('stores a matched price and counts the call', async () => {
    const api = priceApi();
    const r = await fetchLivePrice('onion', 'aldi', { fetchImpl: api.fetchImpl });
    expect(r.status).toBe('ok');
    expect(r.price.product).toMatch(/Brown Onions/);
    expect(api.calls[0].key).toBe('test-key-not-real');
    expect((await usage()).used).toBe(1);
  });
  it('keeps an out-of-stock match, marked out of stock, when nothing else fits', async () => {
    const r = await fetchLivePrice('milk', 'sainsburys', { fetchImpl: priceApi().fetchImpl });
    expect(r.price).toMatchObject({ inStock: false, pence: 145, regularPence: 155, discountPct: 6 });
  });
  it('remembers a miss without storing a price', async () => {
    const r = await fetchLivePrice('cheddar', 'aldi', { fetchImpl: priceApi().fetchImpl });
    expect(r.status).toBe('no-match');
  });
  it('reports a refused key and stops refreshing', async () => {
    const r = await refreshLivePrices({ max: 3, chains: ['lidl'], fetchImpl: priceApi({ status: 403 }).fetchImpl });
    expect(r.results).toHaveLength(1);
    expect(r.results[0]).toMatchObject({ status: 'failed', httpStatus: 403 });
  });
  it('stops at the monthly allowance', async () => {
    const r = await refreshLivePrices({ max: 3, chains: ['morrisons'], fetchImpl: priceApi().fetchImpl });
    expect(r.results.at(-1).status).toBe('budget');
    expect(r.usage.left).toBe(0);
  });
  it('layers live prices over the sample prices, with stock', async () => {
    resetLiveTable();
    const table = await loadLiveTable();
    expect(table.has('aldi:onion')).toBe(true);
    expect(table.has('aldi:cheddar')).toBe(false);
    const prices = await liveAdapter().pricesForItem(getCatalogueItem('onion'));
    const aldi = prices.find((p) => p.chain === 'aldi');
    expect(aldi).toMatchObject({ pence: 79, sourceType: 'live', isEstimate: false, inStock: true });
    expect(prices.find((p) => p.chain === 'tesco').sourceType).toBe('sample');
    expect((await liveCoverage()).byChain.aldi).toBe(1);
  });
  it('shows the live status publicly, without the key', async () => {
    const res = await request(createApp()).get('/api/prices/status');
    expect(res.body.live).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('test-key-not-real');
  });
  it('the manual top-up needs the cron secret', async () => {
    const app = createApp();
    expect((await request(app).post('/api/cron/prices')).status).toBe(401);
    installFakeNet();
    const res = await request(app).post('/api/cron/prices?max=1').set('Authorization', 'Bearer test-secret');
    expect(res.status).toBe(200);
  });
});

describe('Open Food Facts', () => {
  const product = (code, name, extra = {}) => ({ status: 1, product: { product_name: name, brands: 'Brand', allergens_tags: [], states_tags: [], ...extra } });
  const off = (details) =>
    vi.fn(async (url) => {
      const u = String(url);
      if (u.includes('search')) return json({ hits: [{ code: '1', product_name: 'Oat drink' }, { code: '2', product_name: 'Oat milk' }, { code: '3', product_name: 'Oats' }] });
      const code = u.split('/product/')[1].split('.json')[0];
      return details[code] ? json(details[code]) : json({}, 404);
    });

  it('searches, then loads allergens for each hit', async () => {
    const f = off({ 1: product('1', 'Oat drink', { allergens_tags: ['en:gluten'] }), 2: product('2', 'Oat milk'), 3: product('3', 'Oats', { traces_tags: ['en:gluten'] }) });
    const list = await searchProducts('oat milk', { fetchImpl: f });
    expect(list.map((p) => p.allergensKnown)).toEqual([true, true, true]);
    expect(list[0].allergens).toContain('gluten');
  });
  it('marks a hit whose details failed as unknown, never safe', async () => {
    const list = await searchProducts('oats', { fetchImpl: off({ 1: product('1', 'Oat drink') }) });
    expect(list[1]).toMatchObject({ allergensKnown: false, allergens: [] });
  });
  it('unions allergens across products for an ingredient', async () => {
    const f = off({ 1: product('1', 'Oat drink', { allergens_tags: ['en:gluten'] }), 2: product('2', 'Oat milk', { allergens_tags: ['en:milk'] }), 3: product('3', 'Oats') });
    const r = await lookupIngredientAllergens('oats', { fetchImpl: f });
    expect(r).toMatchObject({ status: 'known', allergens: ['gluten', 'milk'] });
  });
  it('returns null for an unknown barcode', async () => {
    expect(await getProduct('000', { fetchImpl: off({}) })).toBeNull();
  });
});

describe("the team's API contract and scanning routes", () => {
  const app = createApp();
  let token;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  beforeAll(async () => {
    installFakeNet();
    token = (await request(app).post('/api/auth/signup').send({ name: 'Sam', email: 'sam@example.com', password: 'correct-horse' })).body.token;
  });

  it('serves /me and the health profile with consent', async () => {
    expect((await request(app).get('/api/me').set(auth())).body.name).toBe('Sam');
    expect((await request(app).get('/api/me/health-profile').set(auth())).status).toBe(404);
    expect((await request(app).put('/api/me/health-profile').set(auth()).send({ allergies: ['milk'] })).status).toBe(400);
    const ok = await request(app).put('/api/me/health-profile').set(auth()).send({ allergies: ['milk'], dietaryPreferences: ['vegetarian'], consent: true });
    expect(ok.body).toMatchObject({ allergies: ['milk'], dietaryPreferences: ['vegetarian'] });
    expect((await request(app).get('/api/me/health-profile').set(auth())).body.consentGivenAt).toBeTruthy();
  });
  it('records and lists transactions against the budget', async () => {
    await request(app).post('/api/transactions').set(auth()).send({ amountPence: 450, description: 'Lunch' });
    await request(app).post('/api/shopping-list/mark-bought').set(auth()).send({ totalPence: 1200, description: 'Big shop' });
    expect((await request(app).get('/api/transactions').set(auth())).body).toHaveLength(2);
    expect((await request(app).get('/api/budget/summary').set(auth())).body.spentPence).toBe(1650);
  });
  it('generates the contract shopping list once there is a plan', async () => {
    expect((await request(app).post('/api/shopping-list/generate').set(auth())).status).toBe(404);
    await request(app).post('/api/plan').set(auth()).send({ seed: 1 });
    const res = await request(app).post('/api/shopping-list/generate').set(auth());
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items.every((i) => typeof i.isEstimate === 'boolean')).toBe(true);
  });
  it('routes to a store by id', async () => {
    const near = await request(app).get('/api/stores/nearby?lat=51.3781&lng=-2.3597').set(auth());
    const res = await request(app).get(`/api/route?fromLat=51.3781&fromLng=-2.3597&storeId=${near.body.stores[0].id}`).set(auth());
    expect(res.body.distanceMetres).toBeGreaterThan(0);
    expect((await request(app).get('/api/route?fromLat=x').set(auth())).status).toBe(400);
  });
  it('stores an Expo push token', async () => {
    expect((await request(app).post('/api/notifications/device').set(auth()).send({ pushToken: 'ExponentPushToken[abc123]' })).status).toBeLessThan(300);
  });
  it('looks up a barcode and warns about the milk allergy', async () => {
    const res = await request(app).get('/api/products/barcode/5000000000017').set(auth());
    expect(res.body.product.name).toBe('Semi skimmed milk');
    expect(res.body.flagged).toEqual(['milk']);
    expect((await request(app).get('/api/products/barcode/12345678').set(auth())).status).toBe(404);
  });
  it('searches products by name', async () => {
    expect((await request(app).get('/api/food/products?q=a').set(auth())).body.products).toEqual([]);
    expect((await request(app).get('/api/food/products?q=milk').set(auth())).status).toBe(200);
  });
  it('gives prices and deals for an item', async () => {
    expect((await request(app).get('/api/food/prices?item=onion').set(auth())).status).toBe(200);
    expect((await request(app).get('/api/food/prices').set(auth())).status).toBe(400);
    expect(Object.keys((await request(app).get('/api/food/discounts?chains=aldi,lidl').set(auth())).body.discounts)).toEqual(['aldi', 'lidl']);
  });
});
