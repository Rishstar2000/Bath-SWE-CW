// Nutrition estimates (FR-1.1, FR-1.2). Pure.
//
// Per-100 g values are typical figures for each catalogue item, rounded, in the style of the UK
// composition tables (McCance and Widdowson's). TheMealDB gives measures as free text ("2 tbsp",
// "400g", "1 large"), so each measure is turned into grams with rough household conversions, and
// a recipe is assumed to serve 4. The result is an estimate and is always labelled as one.
import { matchCatalogue, normaliseName, isFreeIngredient } from './catalogue.js';

// key: [kcal, protein g, carbs g, fat g, fibre g, grams in "one" (an onion, an egg, a clove)]
const PER_100G = {
  onion: [40, 1.2, 8, 0.2, 1.4, 150], 'red-onion': [40, 1.2, 8, 0.2, 1.4, 150], 'spring-onion': [25, 1.8, 3, 0.5, 1.5, 15],
  garlic: [98, 7.9, 16, 0.6, 4.1, 5], ginger: [80, 1.8, 18, 0.8, 2, 15], potato: [77, 2, 17, 0.1, 1.6, 175],
  'sweet-potato': [86, 1.6, 20, 0.1, 3, 200], carrot: [34, 0.6, 7.9, 0.3, 2.6, 70], tomato: [18, 0.9, 3.1, 0.2, 1.2, 85],
  'cherry-tomato': [18, 0.9, 3.1, 0.2, 1.2, 15], pepper: [26, 1, 5, 0.3, 1.7, 160], chilli: [40, 1.9, 8.8, 0.4, 1.5, 10],
  mushroom: [22, 3.1, 0.4, 0.5, 1.1, 18], spinach: [23, 2.9, 1.6, 0.4, 2.1, 30], broccoli: [34, 4.4, 2.7, 0.6, 2.6, 300],
  cauliflower: [30, 2.9, 3, 0.4, 1.8, 600], courgette: [18, 1.8, 1.8, 0.4, 1.2, 200], aubergine: [20, 0.9, 3, 0.4, 2.3, 250],
  cucumber: [12, 0.7, 1.5, 0.1, 0.6, 300], lettuce: [15, 0.8, 1.7, 0.5, 0.9, 300], cabbage: [27, 1.4, 4.4, 0.4, 2.5, 800],
  leek: [31, 1.6, 4.6, 0.5, 2.2, 150], celery: [8, 0.5, 0.9, 0.2, 1.1, 40], avocado: [190, 1.9, 1.9, 19.5, 3.4, 150],
  lemon: [19, 1, 3.2, 0.3, 2.8, 60], lime: [25, 0.6, 8, 0.2, 2.8, 45], banana: [95, 1.2, 23, 0.3, 1.4, 120],
  apple: [52, 0.4, 12, 0.1, 1.8, 150], orange: [47, 1, 11, 0.1, 1.7, 160], berries: [40, 0.8, 7, 0.3, 3.5, 5],
  squash: [45, 1.1, 10, 0.1, 2, 900], beansprouts: [31, 2.9, 4, 0.5, 1.5, 300], 'green-beans': [25, 1.9, 3.2, 0.5, 3.1, 6],
  peas: [69, 6, 9.7, 0.9, 5.1, 3], olives: [145, 1, 0, 15, 3, 4], sweetcorn: [90, 2.9, 17, 1.2, 2, 150],
  coriander: [23, 2.1, 3.7, 0.5, 2.8, 2], parsley: [36, 3, 6, 0.8, 3.3, 2], basil: [23, 3.2, 2.7, 0.6, 1.6, 1],
  mint: [44, 3.8, 5.3, 0.7, 4, 1], thyme: [100, 5.6, 24, 1.7, 14, 1], rosemary: [130, 3.3, 21, 5.9, 14, 1], dill: [43, 3.5, 7, 1.1, 2.1, 1],
  'chicken-breast': [106, 24, 0, 1.1, 0, 170], 'chicken-thigh': [180, 18, 0, 12, 0, 110], 'whole-chicken': [200, 19, 0, 14, 0, 1500],
  'beef-mince': [220, 19, 0, 16, 0, 500], 'beef-steak': [180, 21, 0, 10, 0, 225], beef: [190, 20, 0, 12, 0, 250], pork: [180, 21, 0, 10, 0, 150],
  'pork-mince': [230, 18, 0, 17, 0, 500], lamb: [240, 18, 0, 18, 0, 150], 'lamb-mince': [250, 17, 0, 20, 0, 500],
  bacon: [270, 16, 0.5, 23, 0, 25], sausage: [270, 13, 8, 21, 0.8, 57], ham: [110, 18, 1.4, 3.5, 0, 25],
  chorizo: [450, 24, 2, 38, 0, 100], turkey: [150, 22, 0, 6, 0, 150], duck: [200, 19, 0, 13, 0, 180],
  salmon: [210, 20, 0, 14, 0, 120], 'white-fish': [80, 18, 0, 0.7, 0, 140], tuna: [110, 25, 0, 1, 0, 145],
  prawns: [70, 15, 0, 0.9, 0, 10], mackerel: [300, 19, 0, 25, 0, 100], sardines: [180, 23, 0, 10, 0, 30], mussels: [90, 12, 3.5, 2.2, 0, 15],
  milk: [47, 3.5, 4.8, 1.7, 0, 250], butter: [740, 0.6, 0.6, 82, 0, 15], cheddar: [415, 25, 0.1, 35, 0, 30],
  parmesan: [390, 36, 0, 28, 0, 10], mozzarella: [255, 19, 1, 19, 0, 125], feta: [265, 16, 1.5, 21, 0, 30],
  cream: [340, 2, 3, 36, 0, 15], 'creme-fraiche': [290, 2.4, 2.6, 30, 0, 15], 'cream-cheese': [250, 6, 4, 23, 0, 30],
  yogurt: [80, 5, 6, 3.5, 0, 125], eggs: [145, 12.5, 0.1, 10, 0, 58], bread: [240, 9, 45, 2, 3, 40],
  wraps: [290, 8.5, 50, 6, 2.5, 62], pastry: [400, 6, 40, 24, 1.5, 320], rice: [360, 7, 79, 0.6, 1, 75], basmati: [355, 8, 78, 0.9, 1, 75],
  'risotto-rice': [350, 7, 78, 0.6, 1, 75], pasta: [355, 12, 72, 1.5, 3, 75], spaghetti: [355, 12, 72, 1.5, 3, 75],
  noodles: [360, 12, 70, 2, 3, 65], couscous: [360, 13, 72, 1.5, 4, 65], flour: [340, 10, 72, 1.3, 3, 120],
  cornflour: [355, 0.6, 88, 0.1, 0.1, 8], oats: [375, 11, 60, 8, 9, 40], sugar: [400, 0, 100, 0, 0, 4],
  'brown-sugar': [380, 0.1, 98, 0, 0, 4], honey: [300, 0.4, 82, 0, 0, 21], 'olive-oil': [880, 0, 0, 98, 0, 14],
  'veg-oil': [880, 0, 0, 98, 0, 14], 'sesame-oil': [880, 0, 0, 98, 0, 14], stock: [250, 10, 25, 12, 0.5, 10],
  'soy-sauce': [60, 8, 6, 0, 0, 15], worcestershire: [90, 0.5, 20, 0, 0, 15], 'fish-sauce': [35, 5, 4, 0, 0, 15],
  vinegar: [20, 0.4, 0.6, 0, 0, 15], mustard: [140, 7, 6, 10, 3, 10], mayonnaise: [700, 1, 1.5, 75, 0, 15],
  ketchup: [110, 1.2, 25, 0.1, 0.8, 15], 'hot-sauce': [20, 1, 3, 0.5, 1, 5], 'peanut-butter': [600, 24, 13, 50, 6, 16],
  tahini: [600, 18, 21, 54, 9, 15], 'tinned-tomatoes': [21, 1.1, 3.8, 0.1, 1, 400], passata: [30, 1.4, 5.5, 0.2, 1.2, 500],
  'tomato-puree': [80, 4.5, 14, 0.2, 3, 15], 'coconut-milk': [180, 1.5, 3, 18, 0, 400], chickpeas: [120, 7, 15, 2.5, 5, 240],
  'kidney-beans': [100, 7, 14, 0.5, 6, 240], 'baked-beans': [80, 4.7, 13, 0.3, 3.7, 415], lentils: [320, 24, 48, 1.5, 10, 50],
  'curry-paste': [200, 3, 12, 15, 4, 15], nuts: [600, 20, 10, 52, 8, 3], peanuts: [580, 26, 12, 47, 8, 1],
  seeds: [580, 22, 10, 48, 8, 9], raisins: [300, 2.5, 70, 0.5, 4, 1], chocolate: [540, 6, 55, 32, 7, 10],
  'baking-powder': [50, 0, 25, 0, 0, 4], vanilla: [290, 0, 13, 0, 0, 4], gelatine: [340, 85, 0, 0, 0, 2],
  tofu: [120, 13, 1.5, 7, 1, 280], wine: [80, 0.1, 2.6, 0, 0, 125], salt: [0, 0, 0, 0, 0, 6],
  'black-pepper': [250, 10, 64, 3, 25, 2], cumin: [375, 18, 44, 22, 11, 2], paprika: [280, 14, 54, 13, 35, 2],
  turmeric: [310, 10, 65, 3, 21, 3], 'garam-masala': [380, 15, 45, 15, 25, 2], 'chilli-powder': [280, 13, 50, 14, 35, 2],
  cinnamon: [250, 4, 81, 1.2, 53, 2], 'dried-herbs': [270, 9, 64, 4, 37, 1],
};

export const SERVINGS_PER_RECIPE = 4; // fallback when the weights can't be read
export const PORTION_GRAMS = 350; // a typical plated main
export const NUTRITION_SOURCE = 'Scran estimate from typical UK values, with servings worked out from the recipe\u2019s weight (about 350 g each)';

// TheMealDB doesn't say how many a recipe feeds, so work it out from the total weight: a big
// roast or a whole cake feeds more than four. Between 2 and 10 servings.
export function servingsFor(totalGrams, counted) {
  if (!counted || totalGrams <= 0) return SERVINGS_PER_RECIPE;
  return Math.min(10, Math.max(2, Math.round(totalGrams / PORTION_GRAMS)));
}

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };

function parseAmount(text) {
  let t = String(text || '').toLowerCase();
  for (const [f, v] of Object.entries(FRACTIONS)) t = t.replace(new RegExp(`(\\d*)\\s*${f}`, 'g'), (_m, w) => String(Number(w || 0) + v));
  const range = t.match(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)/);
  if (range) return { n: (Number(range[1]) + Number(range[2])) / 2, rest: t.replace(range[0], ' ') };
  const frac = t.match(/(\d+)\s+(\d+)\/(\d+)/) || null;
  if (frac) return { n: Number(frac[1]) + Number(frac[2]) / Number(frac[3]), rest: t.replace(frac[0], ' ') };
  const simple = t.match(/(\d+)\/(\d+)/);
  if (simple) return { n: Number(simple[1]) / Number(simple[2]), rest: t.replace(simple[0], ' ') };
  const num = t.match(/\d+(?:\.\d+)?/);
  if (num) return { n: Number(num[0]), rest: t.replace(num[0], ' ') };
  return { n: null, rest: t };
}

const UNIT_GRAMS = [
  [/\b(kg|kilos?|kilograms?)\b/, 1000], [/\b(g|grams?|gr)\b/, 1], [/\b(mg)\b/, 0.001], [/\b(l|litres?|liters?)\b/, 1000],
  [/\b(ml|millilitres?|milliliters?)\b/, 1], [/\b(cl)\b/, 10], [/\b(lbs?|pounds?)\b/, 454], [/\b(oz|ounces?)\b/, 28],
  [/\b(tbsp|tbs|tablespoons?|tblsp|tbls)\b/, 15], [/\b(tsp|teaspoons?)\b/, 5], [/\b(cups?)\b/, 200], [/\b(pints?)\b/, 568],
  [/\b(tins?|cans?)\b/, 400], [/\b(pinch|dash|sprinkl\w*|splash)\b/, 0.5], [/\b(handful|bunch)\b/, 25],
  [/\b(knob)\b/, 12], [/\b(slices?)\b/, 30], [/\b(cloves?)\b/, 5], [/\b(sticks?)\b/, 40], [/\b(sprigs?)\b/, 1],
  [/\b(fillets?|breasts?)\b/, 150], [/\b(leaves|leaf)\b/, 0.5],
];

// Grams for one ingredient line. Unknown or "to taste" measures count as nothing.
export function measureGrams(measure, eachGrams = 100) {
  const m = String(measure || '').trim();
  if (!m || /\b(to taste|to serve|garnish|as required|optional|for frying|to fry)\b/i.test(m)) return 0;
  const { n, rest } = parseAmount(m);
  const qty = n ?? 1;
  // "400g" with no space
  const glued = m.toLowerCase().match(/(\d+(?:\.\d+)?)(kg|g|ml|l|oz|lb)\b/);
  if (glued) {
    const unit = { kg: 1000, g: 1, ml: 1, l: 1000, oz: 28, lb: 454 }[glued[2]];
    return Number(glued[1]) * unit;
  }
  for (const [re, grams] of UNIT_GRAMS) if (re.test(rest)) return qty * grams;
  if (/\b(large|big)\b/.test(rest)) return qty * eachGrams * 1.3;
  if (/\b(small)\b/.test(rest)) return qty * eachGrams * 0.7;
  return n == null ? 0 : qty * eachGrams;
}

const zero = () => ({ kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 });
const round = (n) => ({ kcal: Math.round(n.kcal), protein: Math.round(n.protein), carbs: Math.round(n.carbs), fat: Math.round(n.fat), fibre: Math.round(n.fibre) });

// Estimate for one serving of a recipe. coverage = share of ingredient lines we could count.
export function recipeNutrition(recipe, fixedServings) {
  const total = zero();
  let grams = 0;
  let counted = 0;
  let lines = 0;
  for (const ing of recipe.ingredients ?? []) {
    if (isFreeIngredient(ing.name)) continue;
    lines += 1;
    const item = matchCatalogue(ing.name);
    const row = item ? PER_100G[item.key] : null;
    if (!row) continue;
    // Big cuts of meat and whole tins are capped so one odd measure can't swamp the dish.
    const g = Math.min(measureGrams(ing.measure, row[5]), 1500);
    counted += 1;
    grams += g;
    const f = g / 100;
    total.kcal += row[0] * f;
    total.protein += row[1] * f;
    total.carbs += row[2] * f;
    total.fat += row[3] * f;
    total.fibre += row[4] * f;
  }
  const servings = fixedServings ?? servingsFor(grams, counted);
  const per = { kcal: total.kcal / servings, protein: total.protein / servings, carbs: total.carbs / servings, fat: total.fat / servings, fibre: total.fibre / servings };
  return { perServing: round(per), servings, coverage: lines ? Math.round((counted / lines) * 100) / 100 : 0, source: NUTRITION_SOURCE, isEstimate: true };
}

export function addNutrition(a, b) {
  return { kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat, fibre: a.fibre + b.fibre };
}

// Default daily targets when the user hasn't set any: UK reference intakes for an adult.
export const DEFAULT_TARGETS = { kcal: 2000, protein: 50, fibre: 30 };

// Each planned day's estimated intake from the plan's meals (leftover lunches count as a serving).
export function planNutrition(plan, recipesById) {
  return plan.days.map((d) => {
    let day = zero();
    for (const m of d.meals) {
      const r = m.recipeId ? recipesById.get(m.recipeId) : null;
      if (r) day = addNutrition(day, recipeNutrition(r).perServing);
    }
    return { date: d.date, ...round(day) };
  });
}

export function hasNutritionData(key) {
  return Boolean(PER_100G[key]);
}

export function normaliseTargets(t = {}) {
  return {
    kcal: Number.isInteger(t.kcal) ? t.kcal : DEFAULT_TARGETS.kcal,
    protein: Number.isInteger(t.protein) ? t.protein : DEFAULT_TARGETS.protein,
    fibre: Number.isInteger(t.fibre) ? t.fibre : DEFAULT_TARGETS.fibre,
    custom: Number.isInteger(t.kcal) || Number.isInteger(t.protein) || Number.isInteger(t.fibre),
  };
}

export { normaliseName };
