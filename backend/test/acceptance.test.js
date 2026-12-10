// Acceptance tests from report Table 1 that the other files did not yet trace (AT-01A in full for TC-13,
// TC-21, TC-22).
// AT-02D is TC-23 in shopMix.test.js. Outside services are faked (helpers/fakeNet.js).
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { installFakeNet } from './helpers/fakeNet.js';
import { createApp } from '../src/app.js';
import { getDb, resetDbForTests } from '../src/db/index.js';
import { dietConflict } from '../src/services/food/allergens.js';

installFakeNet();
const app = createApp();

async function student(email, profile) {
  const res = await request(app).post('/api/auth/signup').send({ name: 'Sam', email, password: 'correct-horse' });
  const headers = { Authorization: `Bearer ${res.body.token}` };
  await request(app).put('/api/profile').set(headers).send({ healthConsent: true, ...profile });
  return headers;
}

beforeAll(async () => {
  await resetDbForTests();
  await getDb();
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await resetDbForTests();
});

describe('AT-01A: a vegetarian week from the pantry', () => {
  it('AT-01A: within 10 s, 7 days of meat-free meals, pantry items left off the total, total against £40', async () => {
    const as = await student('veg@example.com', { weeklyBudgetPence: 4000, diet: 'vegetarian' });
    for (const name of ['Onions', 'Garlic', 'Rice']) {
      expect((await request(app).post('/api/inventory').set(as).send({ name, quantity: 1 })).status).toBe(201);
    }
    const t0 = Date.now();
    const { plan } = (await request(app).post('/api/plan').set(as).send({ seed: 3 })).body;
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect(plan.days).toHaveLength(7);
    expect(plan.budgetPence).toBe(4000);

    // Meat-free: no ingredient of any planned recipe conflicts with a vegetarian diet.
    for (const id of new Set(plan.recipeIds)) {
      const { recipe } = (await request(app).get(`/api/recipes/${id}`).set(as)).body;
      for (const ing of recipe.ingredients) expect(dietConflict(ing.name, 'vegetarian')).toBeNull();
    }

    // Pantry items are marked as already had and left out of the total.
    const { list } = (await request(app).get('/api/shopping-list').set(as)).body;
    const had = list.items.filter((i) => i.have);
    expect(had.length).toBeGreaterThan(0);
    const toBuy = list.items.filter((i) => !i.have && !i.bought);
    expect(toBuy.some((i) => had.some((h) => h.key === i.key))).toBe(false);
    expect(plan.estimatedCostPence).toBe(list.totalPence);
  });
});

describe('AT-01B: swapping a meal', () => {
  it('AT-01B: the replacement passes the same filter, and the list and total are recalculated', async () => {
    const as = await student('swap@example.com', { weeklyBudgetPence: 4000, allergies: ['sesame'] });
    const before = (await request(app).post('/api/plan').set(as).send({ seed: 3 })).body.plan;
    const out = before.recipeIds[1];
    const outName = before.days.flatMap((d) => d.meals).find((m) => m.recipeId === out).name;

    const res = await request(app).post('/api/plan/swap').set(as).send({ recipeId: out });
    expect(res.status).toBe(200);
    const after = res.body.plan;
    const added = after.recipeIds.filter((id) => !before.recipeIds.includes(id));
    expect(after.recipeIds).not.toContain(out);
    expect(added).toHaveLength(1);

    // Same filter: no sesame, no unverified ingredient (fail closed, D1).
    const { recipe } = (await request(app).get(`/api/recipes/${added[0]}`).set(as)).body;
    expect(recipe.allergens).not.toContain('sesame');
    expect(recipe.unverifiedIngredients).toBe(0);
    expect(recipe.ingredients.some((i) => i.flagged)).toBe(false);

    // Recalculated: the list now buys for the new recipe, not the old one, and the plan total matches it.
    const { list } = (await request(app).get('/api/shopping-list').set(as)).body;
    expect(list.items.some((i) => i.recipes.includes(recipe.name))).toBe(true);
    expect(list.items.some((i) => i.recipes.includes(outName))).toBe(false);
    expect(after.estimatedCostPence).toBe(list.totalPence);
  });
});

describe('AT-01D: a plan that costs more than the money left', () => {
  it('AT-01D: the total is shown against the budget and flagged as over it', async () => {
    const as = await student('tight@example.com', { weeklyBudgetPence: 500 });
    const { plan } = (await request(app).post('/api/plan').set(as).send({ seed: 3 })).body;
    expect(plan.days).toHaveLength(7);
    expect(plan.budgetPence).toBe(500);
    expect(plan.estimatedCostPence).toBeGreaterThan(500);
    expect(plan.overBudget).toBe(true);

    const { list } = (await request(app).get('/api/shopping-list').set(as)).body;
    expect(list.overBudget).toBe(true);
    expect(list.overByPence).toBe(list.totalPence - list.budgetPence);
  });
});
