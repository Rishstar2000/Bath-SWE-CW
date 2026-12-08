import { describe, expect, it } from 'vitest';
import { generatePlan } from '../src/services/food/planner.js';

const mk = (i, cat, ings) => ({ id: `r${i}`, name: `Recipe ${i}`, category: cat, ingredients: ings.map((name) => ({ name, measure: '' })) });
const proteins = ['Chicken Breast', 'Beef Mince', 'Salmon', 'Red Lentils', 'Pork', 'Chickpeas', 'Tofu', 'Lamb'];
const cats = ['Chicken', 'Beef', 'Seafood', 'Vegetarian', 'Pork', 'Vegan', 'Vegan', 'Lamb'];
const recipes = Array.from({ length: 400 }, (_, i) => mk(i, cats[i % 8], [proteins[i % 8], 'Onion', 'Garlic', i % 5 === 0 ? 'Spinach' : 'Carrots', 'Rice']));

describe('meal plan generator (D4, D7)', () => {
  it('plans 7 days within budget in under 10 seconds', () => {
    const t0 = performance.now();
    const plan = generatePlan({ recipes, priceOf: () => 120, budgetPence: 4000, mealsPerDay: 2, cookOnceEatTwice: true, startDate: '2026-12-08' });
    expect(performance.now() - t0).toBeLessThan(10000);
    expect(plan.days).toHaveLength(7);
    expect(plan.overBudget).toBe(false);
    expect(plan.days[1].meals[0]).toMatchObject({ slot: 'Lunch', leftovers: true, recipeId: plan.days[0].meals[1].recipeId });
  });
  it('prefers recipes that use pantry items expiring soon', () => {
    const plan = generatePlan({
      recipes,
      inventory: [{ id: 'i1', name: 'Spinach', quantity: 1, expiryDate: '2026-12-09' }],
      priceOf: () => 120,
      budgetPence: 4000,
      mealsPerDay: 1,
      startDate: '2026-12-08',
    });
    expect(plan.usesPantry).toContainEqual({ name: 'Spinach', expiringSoon: true });
    const first = recipes.find((r) => r.id === plan.recipeIds[0]);
    expect(first.ingredients.map((i) => i.name)).toContain('Spinach');
  });
  it('never repeats a dinner within the week', () => {
    const plan = generatePlan({ recipes, priceOf: () => 120, budgetPence: 99999, mealsPerDay: 1, startDate: '2026-12-08' });
    expect(new Set(plan.recipeIds).size).toBe(7);
  });
});

describe('condiments are not meals', () => {
  it('keeps pickles, jams and sauces out of meal slots but allows "X with Y sauce"', async () => {
    const { isCondiment } = await import('../src/services/food/planner.js');
    expect(isCondiment('Red onion pickle')).toBe(true);
    expect(isCondiment('Muraba-E-Kadu (Pumpkin Jam)')).toBe(true);
    expect(isCondiment('Prawns with Romesco sauce')).toBe(false);
    expect(isCondiment('Chicken in Orange Sauce Recipe (Pollo a la Naranja)')).toBe(false);
  });
});
