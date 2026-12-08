// Recipe store: TheMealDB recipes cached in the database, plus the allergen lookup that
// combines Scran's rules with cached Open Food Facts results.
import { many, query } from '../db/index.js';
import { classifyIngredient } from '../services/food/allergens.js';
import { normaliseName } from '../services/food/catalogue.js';
import { fetchAllMeals } from '../services/food/mealdb.js';
import { lookupIngredientAllergens } from '../services/food/openFoodFacts.js';
import { dbCache } from '../lib/cache.js';

let memo = null;
let loading = null;

function rowToRecipe(r) {
  return { id: r.id, name: r.name, category: r.category, area: r.area, thumb: r.thumb, instructions: r.instructions, ingredients: r.ingredients, source: r.source };
}

export async function loadRecipes() {
  if (memo) return memo;
  if (loading) return loading;
  loading = (async () => {
    let rows = await many('SELECT * FROM recipes');
    if (rows.length < 50) {
      const fetched = await fetchAllMeals();
      if (fetched.length === 0 && rows.length === 0) throw Object.assign(new Error('Recipe service is unavailable right now. Try again shortly.'), { status: 503 });
      // Batched inserts: one round trip per 100 recipes.
      for (let i = 0; i < fetched.length; i += 100) {
        const chunk = fetched.slice(i, i + 100);
        const params = [];
        const values = chunk.map((r, j) => {
          params.push(r.id, r.name, r.category, r.area, r.thumb, r.instructions, JSON.stringify(r.ingredients), r.source);
          const b = j * 8;
          return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8})`;
        });
        await query(
          `INSERT INTO recipes (id, name, category, area, thumb, instructions, ingredients, source)
           VALUES ${values.join(',')} ON CONFLICT (id) DO NOTHING`,
          params,
        );
      }
      rows = await many('SELECT * FROM recipes');
    }
    memo = rows.map(rowToRecipe);
    return memo;
  })();
  try {
    return await loading;
  } finally {
    loading = null;
  }
}

export function resetRecipeMemo() {
  memo = null;
}

export async function getRecipe(id) {
  const all = await loadRecipes();
  return all.find((r) => r.id === id) ?? null;
}

// Allergen lookup: rules first; ingredients the rules cannot place use cached Open Food Facts data.
export async function makeLookup() {
  const cachedRows = await many('SELECT name, allergens, status, source FROM ingredient_allergens');
  const offCache = new Map(cachedRows.map((r) => [r.name, { allergens: r.allergens, status: r.status, source: r.source }]));
  const lookup = (name) => {
    const ruled = classifyIngredient(name);
    if (ruled.status === 'known') return ruled;
    const hit = offCache.get(normaliseName(name));
    return hit ? { name: normaliseName(name), ...hit } : ruled;
  };
  return { lookup, offCache };
}

// Resolve a few unknown ingredients through Open Food Facts (rate limited, so capped per call).
export async function enrichUnknown(names, offCache, limit = 4) {
  const todo = [...new Set(names.map(normaliseName))].filter((n) => !offCache.has(n)).slice(0, limit);
  await Promise.allSettled(
    todo.map(async (n) => {
      const res = await lookupIngredientAllergens(n, { cache: dbCache });
      await query(
        `INSERT INTO ingredient_allergens (name, allergens, status, source) VALUES ($1,$2,$3,$4)
         ON CONFLICT (name) DO UPDATE SET allergens = EXCLUDED.allergens, status = EXCLUDED.status, source = EXCLUDED.source, checked_at = now()`,
        [n, JSON.stringify(res.allergens), res.status, res.source],
      );
      offCache.set(n, res);
    }),
  );
  return todo.length;
}
