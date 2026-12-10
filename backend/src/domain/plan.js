// Plan & basket (D4): Safety Filter -> Planner -> Shopping list, all priced through the adapter.
import { many, one, query } from '../db/index.js';
import { HttpError } from '../lib/http.js';
import { addDays, today, weekStart } from '../lib/dates.js';
import { safetyFilter } from '../services/food/allergens.js';
import { CATALOGUE, SHELF_LIFE_DAYS, getCatalogueItem, isFreeIngredient } from '../services/food/catalogue.js';
import { generatePlan, isMain } from '../services/food/planner.js';
import { getPrices } from '../services/food/prices.js';
import { buildShoppingList, findInInventory, ingredientKey } from '../services/food/shoppingList.js';
import { addSpending, budgetSummary } from './budget.js';
import { listInventory } from './inventory.js';
import { getProfile } from './profile.js';
import { enrichUnknown, loadRecipes, makeLookup } from './recipes.js';
import { logMeals, unlogRecipe } from './nutrition.js';
import { feedbackFor } from './feedback.js';
import { flatmatePurchases, sharedPantry } from './household.js';

const LIST_PREFIX = 'Shopping list';

async function priceTableFor(names) {
  const table = new Map();
  const byKey = new Map();
  for (const n of names) {
    const k = ingredientKey(n);
    if (!byKey.has(k)) byKey.set(k, n);
  }
  await Promise.all(
    [...byKey].map(async ([k, n]) => {
      table.set(k, await getPrices(n));
    }),
  );
  return table;
}

async function catalogueCheapest(chain) {
  const out = new Map();
  await Promise.all(
    CATALOGUE.map(async (item) => {
      const { prices } = await getPrices(item.aliases[0]);
      const p = chain ? prices.find((x) => x.chain === chain) : prices.reduce((a, b) => (b.pence < a.pence ? b : a));
      out.set(item.key, (p ?? prices[0]).pence);
    }),
  );
  return out;
}

async function listBudget(userId) {
  const summary = await budgetSummary(userId);
  const listSpend = summary.entries.filter((e) => e.description.startsWith(LIST_PREFIX)).reduce((s, e) => s + e.amountPence, 0);
  return { summary, budgetForList: summary.weeklyLimitPence - (summary.spentPence - listSpend) };
}

export async function safeRecipesFor(profile) {
  const recipes = await loadRecipes();
  const { lookup, offCache } = await makeLookup();
  let result = safetyFilter(recipes, profile, lookup);
  const restricted = profile.allergies.length > 0 || profile.diet !== 'none';
  if (restricted) {
    // Try to verify a few unknown ingredients via Open Food Facts; fail closed for the rest.
    const unknown = result.excluded.flatMap((e) => e.reasons.filter((r) => r.type === 'unverified').map((r) => r.ingredient));
    const done = await enrichUnknown(unknown, offCache).catch(() => 0);
    if (done) result = safetyFilter(recipes, profile, lookup);
  }
  return { ...result, lookup, total: recipes.length };
}

function summariseExclusions(excluded) {
  const counts = new Map();
  for (const e of excluded) {
    const kinds = new Set(e.reasons.map((r) => (r.type === 'unverified' ? 'unverified' : `${r.type}:${r.detail}`)));
    for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => {
    const [type, detail] = k.split(':');
    return { type, detail: detail ?? null, recipes: n };
  }).sort((a, b) => b.recipes - a.recipes);
}

export async function createPlan(userId, { seed = Date.now() % 100000 } = {}) {
  const started = Date.now();
  const profile = await getProfile(userId);
  const [{ safe, excluded, total }, inventory, { budgetForList }] = await Promise.all([safeRecipesFor(profile), listInventory(userId), listBudget(userId)]);
  const priceMap = await catalogueCheapest(profile.preferredChain);
  const feedback = await feedbackFor(userId);
  const plan = generatePlan({
    recipes: safe,
    liked: feedback.liked,
    exclude: feedback.disliked,
    inventory,
    priceOf: (k) => priceMap.get(k) ?? 150,
    budgetPence: Math.max(0, budgetForList),
    mealsPerDay: profile.mealsPerDay,
    cookOnceEatTwice: profile.cookOnceEatTwice,
    startDate: today(),
    seed,
  });
  const data = {
    ...plan,
    safety: { checked: total, safe: safe.length, excluded: excluded.length, reasons: summariseExclusions(excluded) },
    generatedAt: new Date().toISOString(),
    generationMs: Date.now() - started,
  };
  await query(
    `INSERT INTO meal_plans (user_id, week_start, data) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, week_start) DO UPDATE SET data = EXCLUDED.data, created_at = now()`,
    [userId, weekStart(), JSON.stringify(data)],
  );
  await query('DELETE FROM shopping_purchases WHERE user_id = $1 AND week_start = $2', [userId, weekStart()]);
  return syncCost(userId, data);
}

// The planner's cost is a quick estimate at the cheapest prices. Once the plan is saved,
// replace it with the shopping list's own total so Today, Plan and List quote one number.
// Prices move (live prices refresh daily), so the plan's cost is re-read from the list whenever
// the plan is shown, and saved only when it has changed.
export async function syncCost(userId, data) {
  const list = await shoppingList(userId);
  if (!list) return data;
  if (data.estimatedCostPence === list.totalPence && data.costChain === list.chainName) return data;
  const synced = { ...data, estimatedCostPence: list.totalPence, costChain: list.chainName };
  await query('UPDATE meal_plans SET data = $3 WHERE user_id = $1 AND week_start = $2', [userId, weekStart(), JSON.stringify(synced)]);
  return synced;
}

export async function currentPlan(userId) {
  const row = await one('SELECT data FROM meal_plans WHERE user_id = $1 ORDER BY week_start DESC LIMIT 1', [userId]);
  if (!row) return null;
  const plan = row.data;
  // A plan is current for 7 days from its start.
  if (addDays(plan.startDate, 7) <= today()) return { ...plan, stale: true };
  return plan;
}

// Swap one recipe for the next best safe one. Leftover slots follow their dinner.
export async function swapRecipe(userId, recipeId) {
  const plan = await currentPlan(userId);
  if (!plan) return null;
  const profile = await getProfile(userId);
  const [{ safe }, inventory, { budgetForList }] = await Promise.all([safeRecipesFor(profile), listInventory(userId), listBudget(userId)]);
  const priceMap = await catalogueCheapest(profile.preferredChain);
  const others = plan.recipeIds.filter((id) => id !== recipeId);
  const { disliked } = await feedbackFor(userId);
  const pool = safe.filter((r) => !others.includes(r.id) && r.id !== recipeId && !disliked.includes(r.id));
  const target = safe.find((r) => r.id === recipeId) || (await loadRecipes()).find((r) => r.id === recipeId);
  const sameCourse = pool.filter((r) => (target?.category === 'Breakfast' ? r.category === 'Breakfast' : isMain(r)));
  const single = generatePlan({
    recipes: sameCourse,
    inventory,
    priceOf: (k) => priceMap.get(k) ?? 150,
    budgetPence: Math.max(0, budgetForList),
    mealsPerDay: 1,
    cookOnceEatTwice: false,
    startDate: plan.startDate,
    seed: Date.now() % 100000,
  });
  const replacement =
    target?.category === 'Breakfast'
      ? sameCourse[Math.floor(Math.random() * sameCourse.length)]
      : sameCourse.find((r) => r.id === single.recipeIds[0]);
  if (!replacement) return plan;
  const days = plan.days.map((d) => ({
    ...d,
    meals: d.meals.map((m) =>
      m.recipeId === recipeId ? { ...m, recipeId: replacement.id, name: replacement.name, thumb: replacement.thumb, category: replacement.category, area: replacement.area } : m,
    ),
  }));
  const updated = { ...plan, days, recipeIds: plan.recipeIds.map((id) => (id === recipeId ? replacement.id : id)) };
  await query('UPDATE meal_plans SET data = $3 WHERE user_id = $1 AND week_start = $2', [userId, weekStart(), JSON.stringify(updated)]);
  return syncCost(userId, updated);
}

export async function shoppingList(userId, { chain } = {}) {
  const plan = await currentPlan(userId);
  if (!plan || plan.stale) return null;
  const profile = await getProfile(userId);
  const all = await loadRecipes();
  const recipes = [...new Set(plan.recipeIds)].map((id) => all.find((r) => r.id === id)).filter(Boolean);
  const names = recipes.flatMap((r) => r.ingredients.map((i) => i.name));
  const [inventory, priceTable, { budgetForList, summary }, { lookup }] = await Promise.all([listInventory(userId), priceTableFor(names), listBudget(userId), makeLookup()]);
  const bought = new Set((await many('SELECT item_key FROM shopping_purchases WHERE user_id = $1 AND week_start = $2', [userId, weekStart()])).map((r) => r.item_key));
  // Household: flatmates' shared items count as in the pantry, and their purchases are flagged.
  const [shared, flatmates] = await Promise.all([sharedPantry(userId), flatmatePurchases(userId)]);
  const list = buildShoppingList({
    recipes,
    inventory: [...inventory, ...shared.map((i) => ({ ...i, name: i.name, sharedBy: i.owner }))],
    budgetPence: budgetForList,
    priceTable,
    chain: chain || profile.preferredChain || undefined,
    allergies: profile.allergies,
    bought,
    lookup,
  });
  for (const i of list.items) {
    const f = flatmates.get(i.key);
    if (f && !i.have && !i.bought) i.flatmateBought = f.name;
    if (i.have) {
      const s = shared.find((x) => x.name === i.inventoryName);
      if (s) i.sharedBy = s.owner;
    }
  }
  return { ...list, weekStart: weekStart(), weeklyLimitPence: summary.weeklyLimitPence, spentThisWeekPence: summary.spentPence };
}

// "Mark as bought": writes spending through the budget module and stocks the pantry.
export async function markBought(userId, { itemKeys, chain }) {
  const list = await shoppingList(userId, { chain });
  if (!list) return null;
  const items = list.items.filter((i) => itemKeys.includes(i.key) && !i.have && !i.bought);
  if (items.length === 0) return list;
  const total = items.reduce((s, i) => s + (i.price?.pence ?? 0), 0);
  const week = weekStart();
  for (const i of items) {
    await query('INSERT INTO shopping_purchases (user_id, week_start, item_key) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [userId, week, i.key]);
    const cat = getCatalogueItem(i.key)?.category ?? 'cupboard';
    const life = SHELF_LIFE_DAYS[cat] ?? 7;
    await query('INSERT INTO inventory_items (user_id, name, quantity, unit, category, expiry_date, price_pence, source) VALUES ($1,$2,1,$3,$4,$5,$6,$7)', [
      userId,
      i.name,
      i.price?.pack || i.pack || 'pack',
      cat,
      addDays(today(), life),
      i.price?.pence ?? null,
      'list',
    ]);
  }
  if (total > 0) {
    await addSpending(userId, {
      amountPence: total,
      description: `${LIST_PREFIX}: ${items.length} item${items.length === 1 ? '' : 's'}`,
      chain: list.chain,
    });
  }
  return shoppingList(userId, { chain: list.chain });
}

// "Cooked it": the meal leaves the plan's to-do and its fresh ingredients leave the pantry,
// so next week's plan does not count food that has been eaten. Staples (rice, oil, spices,
// tins, dairy, eggs) are kept: one meal rarely finishes them, and "Used it up" is one tap.
const USED_UP_BY_ONE_MEAL = new Set(['produce', 'herbs', 'meat', 'fish', 'bakery']);

export async function markCooked(userId, recipeId) {
  const plan = await currentPlan(userId);
  if (!plan || plan.stale) return null;
  if (!plan.recipeIds.includes(recipeId)) throw new HttpError(404, 'That meal is not in this week’s plan');
  const recipe = (await loadRecipes()).find((r) => r.id === recipeId);
  const inventory = await listInventory(userId);
  const removed = [];
  const kept = [];
  for (const ing of recipe?.ingredients ?? []) {
    if (isFreeIngredient(ing.name)) continue;
    const have = findInInventory(ingredientKey(ing.name), ing.name, inventory.filter((i) => !removed.some((r) => r.id === i.id)));
    if (!have) continue;
    const category = have.category || getCatalogueItem(ingredientKey(ing.name))?.category;
    if (USED_UP_BY_ONE_MEAL.has(category)) removed.push(have);
    else if (!kept.includes(have.name)) kept.push(have.name);
  }
  if (removed.length) await query('DELETE FROM inventory_items WHERE user_id = $1 AND id = ANY($2::uuid[])', [userId, removed.map((r) => r.id)]);
  const days = plan.days.map((d) => ({
    ...d,
    meals: d.meals.map((m) => (m.recipeId === recipeId && !m.leftovers ? { ...m, cooked: true, removedItems: removed } : m)),
  }));
  const updated = { ...plan, days };
  await query('UPDATE meal_plans SET data = $3 WHERE user_id = $1 AND week_start = $2', [userId, weekStart(), JSON.stringify(updated)]);
  // The cooked meal and its leftover servings count as eaten (FR-1.2).
  const eaten = plan.days.flatMap((d) => d.meals.filter((m) => m.recipeId === recipeId).map((m) => ({ date: m.leftovers ? d.date : today() > d.date ? d.date : today(), slot: m.slot, recipeId })));
  await logMeals(userId, eaten);
  return { plan: updated, usedUp: removed.map((r) => r.name), kept };
}

// Undo "Cooked it": put back exactly what it took out.
export async function unmarkCooked(userId, recipeId) {
  const plan = await currentPlan(userId);
  if (!plan || plan.stale) return null;
  const restore = plan.days.flatMap((d) => d.meals).find((m) => m.recipeId === recipeId && m.cooked)?.removedItems ?? [];
  for (const i of restore) {
    await query(
      'INSERT INTO inventory_items (id, user_id, name, quantity, unit, category, expiry_date) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING',
      [i.id, userId, i.name, i.quantity, i.unit || 'item', i.category || 'other', i.expiryDate],
    );
  }
  const days = plan.days.map((d) => ({
    ...d,
    meals: d.meals.map((m) => {
      if (m.recipeId !== recipeId || !m.cooked) return m;
      const rest = { ...m };
      delete rest.cooked;
      delete rest.removedItems;
      return rest;
    }),
  }));
  const updated = { ...plan, days };
  await query('UPDATE meal_plans SET data = $3 WHERE user_id = $1 AND week_start = $2', [userId, weekStart(), JSON.stringify(updated)]);
  await unlogRecipe(userId, recipeId, plan.startDate);
  return { plan: updated, restored: restore.map((r) => r.name) };
}
