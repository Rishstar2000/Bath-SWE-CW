// TheMealDB: free recipe API (test key "1" is allowed for educational use).
// Recipes are fetched once by first letter (26 calls give the full public set) and cached in the database.
const BASE = 'https://www.themealdb.com/api/json/v1/1';

export function toRecipe(m) {
  const ingredients = [];
  for (let i = 1; i <= 20; i += 1) {
    const name = (m[`strIngredient${i}`] || '').trim();
    if (!name) continue;
    ingredients.push({ name, measure: (m[`strMeasure${i}`] || '').trim() });
  }
  return {
    id: `mealdb-${m.idMeal}`,
    name: m.strMeal.trim(),
    category: m.strCategory || null,
    area: m.strArea || null,
    thumb: m.strMealThumb || null,
    instructions: (m.strInstructions || '').trim(),
    ingredients,
    source: 'TheMealDB',
  };
}

export async function fetchAllMeals({ fetchImpl = fetch } = {}) {
  const letters = 'abcdefghijklmnopqrstuvwxyz'.split('');
  const results = await Promise.allSettled(
    letters.map((l) =>
      fetchImpl(`${BASE}/search.php?f=${l}`, { signal: AbortSignal.timeout(10000) }).then((r) => {
        if (!r.ok) throw new Error(`TheMealDB ${r.status}`);
        return r.json();
      }),
    ),
  );
  const meals = results.flatMap((r) => (r.status === 'fulfilled' ? r.value.meals || [] : []));
  return meals.map(toRecipe);
}

export async function searchMeals(q, { fetchImpl = fetch } = {}) {
  const r = await fetchImpl(`${BASE}/search.php?s=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`TheMealDB ${r.status}`);
  const json = await r.json();
  return (json.meals || []).map(toRecipe);
}
