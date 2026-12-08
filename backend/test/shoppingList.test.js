import { describe, expect, it } from 'vitest';
import { buildShoppingList, ingredientKey } from '../src/services/food/shoppingList.js';
import { getPrices } from '../src/services/food/prices.js';

const recipes = [
  { id: 'r1', name: 'Pasta bake', ingredients: [{ name: 'Penne', measure: '300g' }, { name: 'Cheddar', measure: '100g' }, { name: 'Chopped tomatoes', measure: '1 tin' }, { name: 'Water', measure: '1 cup' }] },
  { id: 'r2', name: 'Satay noodles', ingredients: [{ name: 'Peanut Butter', measure: '3 tbsp' }, { name: 'Egg noodles', measure: '200g' }] },
];

async function table() {
  const t = new Map();
  for (const r of recipes) for (const i of r.ingredients) t.set(ingredientKey(i.name), await getPrices(i.name));
  return t;
}

describe('shopping list', () => {
  it('skips an item already in the inventory', async () => {
    const list = buildShoppingList({ recipes, inventory: [{ name: 'Penne pasta', quantity: 1 }], budgetPence: 5000, priceTable: await table() });
    const penne = list.items.find((i) => i.key === 'pasta');
    expect(penne.have).toBe(true);
    const total = list.items.filter((i) => !i.have).reduce((s, i) => s + i.price.pence, 0);
    expect(list.totalPence).toBe(total);
  });

  it('never lists water', async () => {
    const list = buildShoppingList({ recipes, budgetPence: 5000, priceTable: await table() });
    expect(list.items.some((i) => /water/i.test(i.name))).toBe(false);
  });

  it('flags a list that is over budget', async () => {
    const list = buildShoppingList({ recipes, budgetPence: 100, priceTable: await table() });
    expect(list.overBudget).toBe(true);
    expect(list.overByPence).toBe(list.totalPence - 100);
  });

  it('excludes an item containing an allergen on the profile', async () => {
    const list = buildShoppingList({ recipes, budgetPence: 5000, priceTable: await table(), allergies: ['peanuts'] });
    expect(list.items.some((i) => i.key === 'peanut-butter')).toBe(false);
    expect(list.excluded[0]).toMatchObject({ name: 'Peanut Butter', allergens: ['peanuts'] });
  });

  it('picks the cheapest chain unless one is chosen', async () => {
    const t = await table();
    const cheapest = buildShoppingList({ recipes, budgetPence: 5000, priceTable: t });
    expect(cheapest.chain).toBe(cheapest.totals[0].chain);
    const tesco = buildShoppingList({ recipes, budgetPence: 5000, priceTable: t, chain: 'tesco' });
    expect(tesco.chain).toBe('tesco');
    expect(tesco.totalPence).toBeGreaterThanOrEqual(cheapest.totalPence);
  });
});

describe('bought items', () => {
  it('shows an item bought this week as bought, not as already in the pantry', () => {
    const priceTable = new Map([['onion', { item: { name: 'Onions', category: 'veg' }, prices: [{ chain: 'aldi', chainName: 'Aldi', pence: 90 }] }]]);
    const list = buildShoppingList({
      recipes: [{ id: '1', name: 'Soup', ingredients: [{ name: 'Onion', measure: '1' }] }],
      inventory: [{ name: 'Onions', quantity: 1 }],
      budgetPence: 1000,
      priceTable,
      bought: new Set([list0Key()]),
    });
    const line = list.items[0];
    expect(line.bought).toBe(true);
    expect(line.have).toBe(false);
    expect(list.remainingToBuyPence).toBe(0);
  });
});
function list0Key() { return ingredientKey('Onion'); }
