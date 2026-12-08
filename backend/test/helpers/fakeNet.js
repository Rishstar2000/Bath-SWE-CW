// A stand-in for the outside services (TheMealDB, Open Food Facts, OpenStreetMap, OSRM, Expo push)
// so the API tests run offline, fast and the same every time.
import { vi } from 'vitest';

const PANTRY = [
  ['Chicken Thighs', '6'], ['Onion', '1'], ['Garlic', '2 cloves'], ['Rice', '300g'], ['Chopped Tomatoes', '400g tin'],
  ['Pasta', '400g'], ['Beef Mince', '500g'], ['Carrots', '2'], ['Potatoes', '800g'], ['Milk', '200ml'],
  ['Eggs', '4'], ['Cheddar Cheese', '100g'], ['Kidney Beans', '400g tin'], ['Lentils', '200g'], ['Spinach', '100g'],
  ['Olive Oil', '2 tbsp'], ['Peppers', '2'], ['Mushrooms', '250g'], ['Frozen Peas', '200g'], ['Chickpeas', '400g tin'],
];
const CATEGORIES = ['Chicken', 'Beef', 'Vegetarian', 'Pasta', 'Vegetarian', 'Chicken'];

export function fakeMeals(n = 72) {
  return Array.from({ length: n }, (_, i) => {
    const m = { idMeal: String(90000 + i), strMeal: `Test dish ${i + 1}`, strCategory: CATEGORIES[i % CATEGORIES.length], strArea: 'British', strMealThumb: null, strInstructions: 'Chop.\nCook.\nServe.' };
    const vegetarian = m.strCategory === 'Vegetarian' || m.strCategory === 'Pasta';
    const pool = PANTRY.filter(([name]) => !vegetarian || !/chicken|beef/i.test(name));
    for (let k = 0; k < 5; k += 1) {
      const [name, measure] = pool[(i * 3 + k * 5) % pool.length];
      m[`strIngredient${k + 1}`] = name;
      m[`strMeasure${k + 1}`] = measure;
    }
    if (m.strCategory === 'Chicken') [m.strIngredient1, m.strMeasure1] = ['Chicken Thighs', '6'];
    if (m.strCategory === 'Beef') [m.strIngredient1, m.strMeasure1] = ['Beef Mince', '500g'];
    return m;
  });
}

const HOME = { lat: 51.3781, lng: -2.3597 };
const shops = [
  { id: 1, name: 'Aldi', brand: 'Aldi', dLat: 0.002, dLng: 0.001 },
  { id: 2, name: 'Tesco Express', brand: 'Tesco', dLat: -0.0015, dLng: 0.0005 },
  { id: 3, name: 'Lidl', brand: 'Lidl', dLat: 0.006, dLng: -0.004 },
  { id: 4, name: "Sainsbury's Local", brand: "Sainsbury's", dLat: 0.001, dLng: -0.002 },
];

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function installFakeNet({ meals = fakeMeals() } = {}) {
  const calls = [];
  const fake = vi.fn(async (input, init = {}) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('themealdb.com')) {
      if (url.includes('search.php?f=a')) return json({ meals });
      if (url.includes('search.php?s=')) return json({ meals: meals.slice(0, 2) });
      return json({ meals: null });
    }
    if (url.includes('openfoodfacts')) {
      if (url.includes('/product/5000000000017')) {
        return json({ status: 1, product: { code: '5000000000017', product_name: 'Semi skimmed milk', brands: 'Test Dairy', quantity: '2 pints', allergens_tags: ['en:milk'], nutriments: { 'energy-kcal_100g': 46 } } });
      }
      if (url.includes('search')) return json({ products: [], hits: [] });
      return json({ status: 0 }, 404);
    }
    if (url.includes('overpass') || url.includes('mail.ru')) {
      return json({ elements: shops.map((s) => ({ type: 'node', id: s.id, lat: HOME.lat + s.dLat, lon: HOME.lng + s.dLng, tags: { shop: 'supermarket', name: s.name, brand: s.brand } })) });
    }
    if (url.includes('nominatim')) return json([]);
    if (url.includes('routing.openstreetmap.de')) {
      const legs = (url.split('/driving/')[1].split('?')[0].split(';').length - 1) || 1;
      const leg = { steps: [
        { maneuver: { type: 'depart', bearing_after: 90 }, name: 'Claverton Down Road', distance: 300, duration: 220 },
        { maneuver: { type: 'turn', modifier: 'left' }, name: 'North Road', distance: 200, duration: 150 },
        { maneuver: { type: 'roundabout', exit: 2 }, name: '', distance: 50, duration: 40 },
        { maneuver: { type: 'arrive' }, name: '', distance: 0, duration: 0 },
      ] };
      return json({ code: 'Ok', routes: [{ distance: 550 * legs, duration: 410 * legs, geometry: { type: 'LineString', coordinates: [[HOME.lng, HOME.lat], [HOME.lng + 0.001, HOME.lat + 0.002]] }, legs: Array.from({ length: legs }, () => leg) }] });
    }
    if (url.includes('exp.host')) return json({ data: [{ status: 'ok' }] });
    if (url.includes('rapidapi')) return json({ message: 'not in tests' }, 403);
    return json({ error: `fakeNet has no route for ${url} (${init.method ?? 'GET'})` }, 599);
  });
  vi.stubGlobal('fetch', fake);
  return { calls, HOME };
}
