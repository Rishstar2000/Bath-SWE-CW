import { describe, expect, it } from 'vitest';
import { classifyIngredient, dietConflict, safetyFilter } from '../src/services/food/allergens.js';

const r = (id, ...names) => ({ id, name: id, ingredients: names.map((name) => ({ name, measure: '' })) });
const recipes = [
  r('stir-fry', 'Chicken Breast', 'Soy Sauce', 'Garlic', 'Spring Onions'),
  r('satay', 'Chicken Thighs', 'Peanut Butter', 'Lime'),
  r('mystery', 'Chicken', 'Mystery Spice Blend'),
  r('dal', 'Red Lentils', 'Onion', 'Turmeric', 'Coconut Milk'),
  r('prawn-curry', 'King Prawns', 'Coconut Milk', 'Thai Red Curry Paste'),
];

describe('fail-closed safety filter (D1)', () => {
  it('shows every recipe when there are no restrictions', () => {
    expect(safetyFilter(recipes, {}).safe).toHaveLength(5);
  });
  it('excludes a recipe with an allergen on the profile', () => {
    const { safe, excluded } = safetyFilter(recipes, { allergies: ['peanuts'] });
    expect(safe.map((x) => x.id)).not.toContain('satay');
    expect(excluded.find((e) => e.recipe.id === 'satay').reasons[0]).toMatchObject({ type: 'allergen', detail: 'peanuts' });
  });
  it('excludes a recipe with unknown allergen data instead of guessing', () => {
    const { safe, excluded } = safetyFilter(recipes, { allergies: ['sesame'] });
    expect(safe.map((x) => x.id)).not.toContain('mystery');
    expect(excluded.find((e) => e.recipe.id === 'mystery').reasons[0].type).toBe('unverified');
  });
  it('produces zero unsafe recipes for a soya and crustacean allergy', () => {
    const { safe } = safetyFilter(recipes, { allergies: ['soya', 'crustaceans'] });
    expect(safe.map((x) => x.id).sort()).toEqual(['dal', 'satay']);
  });
  it('applies diets', () => {
    expect(safetyFilter(recipes, { diet: 'vegan' }).safe.map((x) => x.id)).toEqual(['dal']);
    expect(dietConflict('Bacon', 'halal')).toBe('pork');
    expect(dietConflict('Red Kidney Beans', 'vegetarian')).toBeNull();
    expect(dietConflict('Parmesan', 'vegetarian')).toBe('animal rennet');
  });
  it('does not confuse look-alike names', () => {
    expect(classifyIngredient('Coconut Milk').allergens).toEqual([]);
    expect(classifyIngredient('Butter Beans').allergens).toEqual([]);
    expect(classifyIngredient('Cornflour').allergens).toEqual([]);
    expect(classifyIngredient('Worcestershire Sauce').allergens).toContain('fish');
    expect(classifyIngredient('chicken nuggets').status).toBe('unknown');
  });
});
