// Meal Plan Generator (D4, D7). Pure: receives recipes that already passed the Safety Filter.
// Greedy: each pick scores pantry use (expiring items count triple), shared ingredients,
// marginal cost at the chosen chain and variety, while keeping the week within budget.
import crypto from 'node:crypto';
import { addDays, daysBetween } from '../../lib/dates.js';
import { isFreeIngredient } from './catalogue.js';
import { findInInventory, ingredientKey } from './shoppingList.js';

const NOT_MAINS = new Set(['Dessert', 'Side', 'Starter', 'Breakfast']);

// TheMealDB files some condiments under main categories ("Red onion pickle" is Vegan).
// A dish whose head noun is a condiment is not a meal, unless it is "X in/with Y sauce".
const CONDIMENT = /\b(jam|pickles?|sauce|chutney|relish|dressing|dip|salsa|marmalade|syrup|stock|broth|paste|mayo|mayonnaise|butter|spread|seasoning|marinade|vinaigrette|pesto|sauerkraut|kimchi|slaw|coleslaw|raita|hummus|houmous|guacamole|gravy|compote|curd|ketchup|oil|vinegar|glaze|rub|sugar|bread|breads|naan|flatbreads?|pitta|chapati|roti)$/i;
export function isCondiment(name = '') {
  const parts = [name.replace(/\(.*?\)/g, ''), ...(name.match(/\((.*?)\)/g) || []).map((p) => p.slice(1, -1))];
  return parts.some((p) => {
    const t = p.replace(/\brecipe\b/gi, '').trim();
    return CONDIMENT.test(t) && !/\b(in|with|and)\b/i.test(t);
  });
}
export const isMain = (r) => !NOT_MAINS.has(r.category) && !isCondiment(r.name);

export function slotsFor(mealsPerDay) {
  if (mealsPerDay <= 1) return ['Dinner'];
  if (mealsPerDay === 2) return ['Lunch', 'Dinner'];
  return ['Breakfast', 'Lunch', 'Dinner'];
}

function jitter(seed, id) {
  return crypto.createHash('sha1').update(`${seed}:${id}`).digest().readUInt32BE(0) / 0xffffffff;
}

function prepare(recipe, inventory, startDate) {
  const keys = [];
  const pantry = [];
  for (const ing of recipe.ingredients) {
    if (isFreeIngredient(ing.name)) continue;
    const key = ingredientKey(ing.name);
    if (keys.includes(key)) continue;
    keys.push(key);
    const have = findInInventory(key, ing.name, inventory);
    if (have) {
      const days = have.expiryDate ? daysBetween(startDate, have.expiryDate) : null;
      pantry.push({ key, name: have.name, id: have.id, expiringSoon: days !== null && days <= 3 });
    }
  }
  return { recipe, keys, pantry };
}

/**
 * @param {object} a
 * @param {object[]} a.recipes  safe recipes only
 * @param {object[]} a.inventory  [{ id, name, quantity, expiryDate }]
 * @param {(key:string)=>number} a.priceOf  pence for one pack at the chosen chain
 * @param {number} a.budgetPence
 * @param {number} a.mealsPerDay
 * @param {boolean} a.cookOnceEatTwice
 * @param {string} a.startDate  ISO date of day 1
 * @param {string|number} [a.seed]  change to get a different plan
 * @param {string[]} [a.exclude]  recipe ids to avoid (including ones the user disliked)
 * @param {string[]} [a.liked]  recipe ids the user liked: favoured, but still costed and varied
 */
export function generatePlan({ recipes, inventory = [], priceOf, budgetPence, mealsPerDay = 2, cookOnceEatTwice = true, startDate, seed = 0, exclude = [], liked = [] }) {
  const likedSet = new Set(liked);
  const slots = slotsFor(mealsPerDay);
  const mains = recipes.filter((r) => isMain(r) && !exclude.includes(r.id)).map((r) => prepare(r, inventory, startDate));
  const breakfasts = recipes.filter((r) => r.category === 'Breakfast' && !exclude.includes(r.id)).map((r) => prepare(r, inventory, startDate));

  const needsLunch = slots.includes('Lunch');
  const mainCount = needsLunch && !cookOnceEatTwice ? 14 : 7;
  const bought = new Set(); // keys already on this week's list
  let spent = 0;
  const picks = [];

  const marginal = (c) =>
    c.keys.reduce((sum, k) => (bought.has(k) || c.pantry.some((p) => p.key === k) ? sum : sum + priceOf(k)), 0);

  const pick = (pool, count) => {
    const chosen = [];
    for (let n = 0; n < count; n += 1) {
      const used = new Set([...picks, ...chosen].map((c) => c.recipe.id));
      const recent = [...picks, ...chosen].slice(-2).map((c) => c.recipe.category);
      const remaining = Math.max(0, budgetPence - spent);
      const slotsLeft = count - n;
      const fairShare = remaining / slotsLeft;
      let best = null;
      for (const c of pool) {
        if (used.has(c.recipe.id)) continue;
        const cost = marginal(c);
        const pantryScore = c.pantry.reduce((s, p) => s + (p.expiringSoon ? 3 : 1), 0);
        const shared = c.keys.filter((k) => bought.has(k)).length;
        const variety = recent.includes(c.recipe.category) ? 1 : 0;
        const complexity = Math.max(0, c.keys.length - 12);
        const overShare = Math.max(0, cost - fairShare);
        const score = (likedSet.has(c.recipe.id) ? 110 : 0) + pantryScore * 120 + shared * 35 - cost - overShare * 2 - variety * 140 - complexity * 25 + jitter(seed, c.recipe.id) * 90;
        if (!best || score > best.score) best = { c, score, cost };
      }
      if (!best) break;
      chosen.push(best.c);
      spent += best.cost;
      best.c.keys.forEach((k) => bought.add(k));
    }
    return chosen;
  };

  const mainPicks = pick(mains, mainCount);
  picks.push(...mainPicks);
  const breakfastPicks = slots.includes('Breakfast') ? pick(breakfasts, Math.min(3, breakfasts.length)) : [];
  picks.push(...breakfastPicks);

  const days = [];
  let mi = 0;
  for (let d = 0; d < 7; d += 1) {
    const meals = [];
    for (const slot of slots) {
      let entry = null;
      if (slot === 'Breakfast') {
        const b = breakfastPicks.length ? breakfastPicks[d % breakfastPicks.length] : null;
        if (b) entry = { recipe: b.recipe, leftovers: d >= breakfastPicks.length };
      } else if (slot === 'Lunch' && cookOnceEatTwice) {
        // Yesterday's dinner, cooked once and eaten twice. Day one gets its own recipe only if spare.
        if (d > 0) entry = { recipe: mainPicks[d - 1]?.recipe, leftovers: true };
      } else {
        const m = mainPicks[mi];
        mi += 1;
        if (m) entry = { recipe: m.recipe, leftovers: false };
      }
      meals.push(
        entry?.recipe
          ? { slot, recipeId: entry.recipe.id, name: entry.recipe.name, thumb: entry.recipe.thumb, category: entry.recipe.category, area: entry.recipe.area, leftovers: entry.leftovers }
          : { slot, recipeId: null, name: null, leftovers: false },
      );
    }
    days.push({ date: addDays(startDate, d), meals });
  }

  const usesPantry = [...new Map(picks.flatMap((p) => p.pantry).map((p) => [p.name, p])).values()];
  return {
    startDate,
    mealsPerDay,
    cookOnceEatTwice,
    days,
    recipeIds: picks.map((p) => p.recipe.id),
    estimatedCostPence: spent,
    budgetPence,
    overBudget: spent > budgetPence,
    usesPantry: usesPantry.map((p) => ({ name: p.name, expiringSoon: p.expiringSoon })),
    candidateCount: mains.length,
    seed,
  };
}
