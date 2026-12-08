// Nutrition tracking (FR-1.1 targets, FR-1.2 progress week to week). Estimates only, labelled.
import { many, one, query } from '../db/index.js';
import { addDays, today, weekStart } from '../lib/dates.js';
import { DEFAULT_TARGETS, NUTRITION_SOURCE, normaliseTargets, planNutrition, recipeNutrition } from '../services/food/nutrition.js';
import { loadRecipes } from './recipes.js';

export async function getTargets(userId) {
  const row = await one('SELECT kcal_target, protein_target, fibre_target FROM profiles WHERE user_id = $1', [userId]);
  return normaliseTargets({ kcal: row?.kcal_target ?? undefined, protein: row?.protein_target ?? undefined, fibre: row?.fibre_target ?? undefined });
}

export async function saveTargets(userId, { kcal = null, protein = null, fibre = null }) {
  await query(
    `INSERT INTO profiles (user_id, kcal_target, protein_target, fibre_target) VALUES ($1,$2,$3,$4)
     ON CONFLICT (user_id) DO UPDATE SET kcal_target = $2, protein_target = $3, fibre_target = $4, updated_at = now()`,
    [userId, kcal, protein, fibre],
  );
  return getTargets(userId);
}

// Log a cooked meal and the leftover servings that come from it.
export async function logMeals(userId, meals) {
  const recipes = await loadRecipes();
  for (const m of meals) {
    const r = recipes.find((x) => x.id === m.recipeId);
    if (!r) continue;
    const n = recipeNutrition(r).perServing;
    await query(
      `INSERT INTO meal_log (user_id, eaten_on, slot, recipe_id, name, kcal, protein, carbs, fat, fibre)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (user_id, eaten_on, slot) DO UPDATE SET recipe_id = $4, name = $5, kcal = $6, protein = $7, carbs = $8, fat = $9, fibre = $10`,
      [userId, m.date, m.slot, r.id, r.name, n.kcal, n.protein, n.carbs, n.fat, n.fibre],
    );
  }
}

export async function unlogRecipe(userId, recipeId, fromDate) {
  await query('DELETE FROM meal_log WHERE user_id = $1 AND recipe_id = $2 AND eaten_on >= $3', [userId, recipeId, fromDate]);
}

const avg = (rows, key, days) => (days ? Math.round(rows.reduce((s, r) => s + Number(r[key]), 0) / days) : 0);

// Weekly averages per day eaten (days with at least one logged meal), for the last `weeks` weeks.
export async function weeklyHistory(userId, weeks = 6, on = today()) {
  const first = addDays(weekStart(on), -7 * (weeks - 1));
  const rows = await many('SELECT eaten_on, kcal, protein, carbs, fat, fibre FROM meal_log WHERE user_id = $1 AND eaten_on >= $2', [userId, first]);
  const out = [];
  for (let w = 0; w < weeks; w += 1) {
    const start = addDays(first, 7 * w);
    const end = addDays(start, 7);
    const inWeek = rows.filter((r) => {
      const d = typeof r.eaten_on === 'string' ? r.eaten_on.slice(0, 10) : r.eaten_on.toISOString().slice(0, 10);
      return d >= start && d < end;
    });
    const byDay = new Map();
    for (const r of inWeek) {
      const d = typeof r.eaten_on === 'string' ? r.eaten_on.slice(0, 10) : r.eaten_on.toISOString().slice(0, 10);
      const cur = byDay.get(d) ?? { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
      for (const k of Object.keys(cur)) cur[k] += Number(r[k]);
      byDay.set(d, cur);
    }
    const days = [...byDay.values()];
    out.push({
      weekStart: start,
      daysLogged: days.length,
      meals: inWeek.length,
      perDay: { kcal: avg(days, 'kcal', days.length), protein: avg(days, 'protein', days.length), carbs: avg(days, 'carbs', days.length), fat: avg(days, 'fat', days.length), fibre: avg(days, 'fibre', days.length) },
    });
  }
  return out;
}

export async function nutritionSummary(userId, plan) {
  const targets = await getTargets(userId);
  let planned = [];
  if (plan && !plan.stale) {
    const recipes = await loadRecipes();
    planned = planNutrition(plan, new Map(recipes.map((r) => [r.id, r])));
  }
  const history = await weeklyHistory(userId);
  const thisWeek = history[history.length - 1];
  const lastWeek = history[history.length - 2];
  const plannedAvg = planned.length
    ? { kcal: Math.round(planned.reduce((s, d) => s + d.kcal, 0) / planned.length), protein: Math.round(planned.reduce((s, d) => s + d.protein, 0) / planned.length), fibre: Math.round(planned.reduce((s, d) => s + d.fibre, 0) / planned.length) }
    : null;
  return { targets, planned, plannedAvg, history, thisWeek, lastWeek, source: NUTRITION_SOURCE, isEstimate: true, defaults: DEFAULT_TARGETS };
}
