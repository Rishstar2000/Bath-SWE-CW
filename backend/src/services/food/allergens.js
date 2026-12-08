// Fail-closed Allergen Safety Filter (D1). Runs BEFORE the planner.
// An ingredient is 'known' only if a rule or Open Food Facts says what it contains.
// For a user with any allergy or diet, a recipe with an 'unknown' ingredient is excluded, never guessed.
import { normaliseName } from './catalogue.js';

// UK Food Information Regulations: the 14 major allergens.
export const ALLERGENS = [
  { key: 'celery', label: 'Celery' },
  { key: 'gluten', label: 'Gluten' },
  { key: 'crustaceans', label: 'Crustaceans' },
  { key: 'eggs', label: 'Eggs' },
  { key: 'fish', label: 'Fish' },
  { key: 'lupin', label: 'Lupin' },
  { key: 'milk', label: 'Milk' },
  { key: 'molluscs', label: 'Molluscs' },
  { key: 'mustard', label: 'Mustard' },
  { key: 'nuts', label: 'Tree nuts' },
  { key: 'peanuts', label: 'Peanuts' },
  { key: 'sesame', label: 'Sesame' },
  { key: 'soya', label: 'Soya' },
  { key: 'sulphites', label: 'Sulphites' },
];
export const ALLERGEN_KEYS = ALLERGENS.map((a) => a.key);

export const DIETS = [
  { key: 'none', label: 'No restrictions' },
  { key: 'vegetarian', label: 'Vegetarian' },
  { key: 'vegan', label: 'Vegan' },
  { key: 'pescatarian', label: 'Pescatarian' },
  { key: 'halal', label: 'Halal' },
];
export const DIET_KEYS = DIETS.map((d) => d.key);

const w = (words) => new RegExp(`\\b(${words})\\b`);

// Exceptions are checked first: these names contain an allergen word but not the allergen.
const EXCEPTIONS = [
  [w('coconut milk|coconut cream|coconut oil|coconut'), []],
  [w('butter beans?|butternut squash|butternut'), []],
  [w('cream of tartar'), []],
  [w('cornflour|corn flour|cornstarch|corn starch|rice flour'), []],
  [w('rice noodles|rice vermicelli|rice paper'), []],
  [w('corn tortillas?'), []],
  [w('nutmeg'), []],
  [w('oyster mushrooms?'), []],
  [w('kidney beans?|red kidney beans'), []],
  [w('peanut butter'), ['peanuts']],
  [w('almond milk'), ['nuts']],
  [w('oat milk'), ['gluten']],
  [w('soy milk|soya milk'), ['soya']],
  [w('gram flour|chickpea flour'), []],
  [w('almond flour|ground almonds'), ['nuts']],
  [w('egg noodles'), ['gluten', 'eggs']],
  [w('sweet chilli sauce'), []],
  [w('sesame oil|toasted sesame oil'), ['sesame']],
  [w('groundnut oil'), ['peanuts']],
  [w('fish sauce'), ['fish']],
  [w('oyster sauce'), ['molluscs', 'gluten', 'soya']],
  [w('worcestershire sauce|worcestershire'), ['fish', 'gluten', 'sulphites']],
  [w('soy sauce|dark soy sauce|light soy sauce'), ['soya', 'gluten']],
  [w('tamari'), ['soya']],
  [w('goats cheese|goat cheese'), ['milk']],
];

const RULES = [
  [w('flour|plain flour|self raising flour|wholemeal|wheat|semolina|spelt|rye|barley|bulgur|bulgur wheat|couscous|seitan|malt|malt vinegar'), ['gluten']],
  [w('bread|breadcrumbs|bread crumbs|panko|baguette|ciabatta|sourdough|pitta|pita|naan|buns?|rolls|crumpets?|english muffins?|croutons|tortillas?|wraps|taco shells|crackers|biscuits?|digestives?|cake|pizza dough'), ['gluten']],
  [w('pasta|penne|fusilli|rigatoni|farfalle|macaroni|orzo|conchiglie|spaghetti|linguine|gnocchi'), ['gluten']],
  [w('lasagne|lasagne sheets|tagliatelle|pappardelle|fettuccine|fresh pasta|ravioli|tortellini'), ['gluten', 'eggs']],
  [w('noodles|udon|ramen|soba'), ['gluten']],
  [w('pastry|puff pastry|shortcrust pastry|filo|filo pastry|pie crust'), ['gluten', 'milk']],
  [w('oats|rolled oats|porridge oats|oatmeal'), ['gluten']],
  [w('beer|ale|stout|lager'), ['gluten', 'sulphites']],
  [w('stock|stock cubes?|bouillon|broth|gravy'), ['celery', 'gluten']],
  [w('sausages?|chipolatas?'), ['gluten', 'sulphites']],
  [w('milk|whole milk|semi skimmed milk|skimmed milk|buttermilk|condensed milk|evaporated milk|butter|ghee|cream|double cream|single cream|sour cream|soured cream|whipping cream|creme fraiche|ice cream|custard|whey|yogurt|yoghurt|kefir'), ['milk']],
  [w('cheese|cheddar|parmesan|mozzarella|feta|ricotta|mascarpone|paneer|halloumi|brie|camembert|gruyere|emmental|pecorino|stilton|grana padano|burrata|red leicester|monterey jack|cream cheese|soft cheese'), ['milk']],
  [w('chocolate|milk chocolate|dark chocolate|chocolate chips'), ['milk', 'soya']],
  [w('eggs?|egg yolks?|egg whites?|yolks?|meringue|brioche'), ['eggs']],
  [w('mayonnaise|mayo|aioli'), ['eggs', 'mustard']],
  [w('fish|cod|haddock|salmon|smoked salmon|tuna|mackerel|sardines?|anchovy|anchovies|pollock|hake|sea bass|trout|tilapia|monkfish|plaice|sole|kippers?|halibut|swordfish|whitebait|snapper|sea bream|caviar'), ['fish']],
  [w('prawns?|king prawns|shrimps?|crab|lobster|crayfish|langoustines?|scampi'), ['crustaceans']],
  [w('mussels|clams|oysters?|squid|calamari|octopus|scallops?|cockles|whelks|snails'), ['molluscs']],
  [w('peanuts?|satay'), ['peanuts']],
  [w('almonds?|cashews?|cashew nuts|walnuts?|pecans?|hazelnuts?|pistachios?|macadamia|brazil nuts?|pine nuts|nuts|praline|marzipan|frangipane|nutella|pesto'), ['nuts']],
  [w('sesame|sesame seeds?|tahini|hummus|houmous|halva|za atar|zaatar'), ['sesame']],
  [w('soy|soya|tofu|silken tofu|firm tofu|tempeh|edamame|miso|soybeans?|teriyaki|hoisin'), ['soya']],
  [w('teriyaki|hoisin'), ['gluten']],
  [w('celery|celeriac|celery salt'), ['celery']],
  [w('mustard|mustard seeds?|dijon|dijon mustard|english mustard|wholegrain mustard|piccalilli'), ['mustard']],
  [w('lupin'), ['lupin']],
  [w('wine|red wine|white wine|dry white wine|sherry|port|marsala|prosecco|cider|wine vinegar|red wine vinegar|white wine vinegar|balsamic|balsamic vinegar|dried apricots|mirin|shaoxing wine|rice wine'), ['sulphites']],
];

// Whole foods with none of the 14 allergens. Only these (and rule hits) count as 'known'.
// Matching is phrase-first (longest phrase wins), then every leftover word must be a harmless modifier.
const SAFE_PHRASES = [
  'water', 'salt', 'sea salt', 'kosher salt', 'rock salt', 'black pepper', 'white pepper', 'pepper', 'peppercorns', 'sichuan pepper',
  'sugar', 'caster sugar', 'icing sugar', 'powdered sugar', 'granulated sugar', 'brown sugar', 'soft sugar', 'muscovado', 'demerara', 'palm sugar',
  'honey', 'maple syrup', 'golden syrup', 'black treacle', 'treacle', 'molasses', 'agave',
  'olive oil', 'vegetable oil', 'sunflower oil', 'rapeseed oil', 'oil', 'cooking oil', 'canola oil', 'lard', 'suet', 'goose fat', 'duck fat', 'beef dripping',
  'rice', 'basmati', 'long grain rice', 'jasmine rice', 'arborio', 'brown rice', 'wild rice', 'paella rice', 'sushi rice', 'quinoa', 'polenta', 'cornmeal', 'buckwheat', 'tapioca', 'cassava', 'plantain', 'breadfruit',
  'potato', 'potatoes', 'sweet potato', 'sweet potatoes', 'jersey royal', 'starch', 'potato starch',
  'onion', 'onions', 'shallot', 'shallots', 'challots', 'scallion', 'scallions', 'garlic', 'clove', 'cloves', 'garlic powder', 'onion powder',
  'ginger', 'ginger paste', 'garlic paste', 'ginger garlic paste', 'tamarind', 'tamarind paste', 'galangal', 'lemongrass', 'lime leaves', 'makrut lime leaves', 'kaffir lime leaves', 'banana leaves', 'curry leaves',
  'chilli', 'chillies', 'chili', 'chilies', 'birds eye chillies', 'jalapeno', 'jalapenos', 'scotch bonnet', 'pul biber',
  'carrot', 'carrots', 'tomato', 'tomatoes', 'tomatos', 'tomato puree', 'tomato paste', 'passata', 'chopped tomatoes',
  'pepper', 'peppers', 'bell pepper', 'romano pepper', 'mushroom', 'mushrooms', 'shiitake mushrooms', 'chestnut mushroom', 'spinach', 'broccoli', 'cauliflower',
  'courgette', 'courgettes', 'zucchini', 'aubergine', 'aubergines', 'eggplant', 'cucumber', 'lettuce', 'iceberg lettuce', 'rocket', 'cabbage', 'kale', 'callaloo',
  'leek', 'leeks', 'avocado', 'avocados', 'squash', 'pumpkin', 'beetroot', 'parsnip', 'parsnips', 'swede', 'turnip', 'turnips', 'radish', 'radishes', 'daikon radish',
  'asparagus', 'sweetcorn', 'corn', 'corn on the cob', 'peas', 'sugar snap peas', 'mangetout', 'green beans', 'fine beans', 'runner beans', 'broad beans',
  'beansprouts', 'bean sprouts', 'pak choi', 'bok choy', 'fennel', 'fennel bulb', 'artichoke', 'okra', 'olive', 'olives', 'capers', 'gherkin', 'gherkins', 'water chestnut', 'water chestnuts',
  'lemon', 'lemons', 'lime', 'limes', 'juice', 'zest', 'orange', 'oranges', 'apple', 'apples', 'banana', 'bananas', 'pear', 'pears', 'grapes',
  'strawberries', 'blueberries', 'raspberries', 'blackberries', 'berries', 'mango', 'mangoes', 'pineapple', 'peach', 'peaches', 'plum', 'plums', 'cherries', 'figs', 'apricot', 'apricots',
  'cranberries', 'pomegranate', 'coconut', 'desiccated coconut', 'coconut milk', 'coconut cream', 'dates', 'rhubarb', 'kiwi', 'melon', 'watermelon',
  'coriander', 'cilantro', 'parsley', 'basil', 'mint', 'thyme', 'rosemary', 'dill', 'sage', 'tarragon', 'chives', 'marjoram', 'bay leaf', 'bay leaves', 'oregano', 'mixed herbs',
  'italian seasoning', 'herbes de provence', 'cumin', 'paprika', 'cayenne', 'turmeric', 'garam masala', 'curry powder', 'chilli powder', 'chili powder', 'chilli flakes', 'chili flakes',
  'red pepper flakes', 'cinnamon', 'nutmeg', 'cardamom', 'cardomom', 'star anise', 'allspice', 'caraway', 'caraway seed', 'caraway seeds', 'fennel seeds', 'fenugreek', 'saffron', 'sumac',
  'five spice', 'chinese five spice', 'harissa spice', 'vanilla', 'vanilla extract', 'vanilla pod', 'cocoa', 'cocoa powder', 'cacao', 'baking powder', 'bicarbonate of soda',
  'baking soda', 'yeast', 'gelatine', 'gelatin', 'cornflour', 'cornstarch', 'rose water', 'orange blossom water', 'poppy seeds', 'nigella seeds', 'cumin seeds', 'coriander seeds',
  'chicken', 'beef', 'mince', 'steak', 'sirloin', 'rump steak', 'brisket', 'pork', 'lamb', 'mutton', 'turkey', 'duck', 'goose', 'bacon', 'pancetta', 'lardons', 'ham', 'gammon',
  'prosciutto', 'parma ham', 'veal', 'venison', 'goat', 'rabbit', 'oxtail', 'liver', 'chorizo',
  'chickpeas', 'chick peas', 'lentils', 'split peas', 'black beans', 'cannellini beans', 'butter beans', 'borlotti beans', 'pinto beans', 'haricot beans', 'kidney beans',
  'white beans', 'baked beans', 'beans', 'vinegar', 'white vinegar', 'cider vinegar', 'rice vinegar', 'ketchup', 'tomato ketchup',
].sort((a, b) => b.length - a.length);

// Words that describe a safe food without changing what it is.
const MODIFIERS = new Set(
  ('leaves leaf powder juice zest stalk stalks stick sticks bulb bulbs pod pods seed seeds fillet fillets thigh thighs leg legs wing wings breast breasts drumsticks shoulder ' +
    'belly slices loin chops chop shin ribs back neck cheeks soft golden light dark clear granulated powdered caster red green white yellow black brown pink baby new floury ' +
    'russet jersey royal braeburn bramley granny smith kosher plain hot sweet smoked fresh warm cold boiling ice lean extra virgin thick thin cut sprigs sprig handful bunch ' +
    'pinch dash cubes cube strips piece pieces chunks wedges florets ears kernels heads head stems stem shredded flakes ground dried whole long grain ripe unsalted cooking ' +
    'english scotch bonnet birds eye savoy little gem iceberg romaine chestnut button shiitake portobello oyster bone bones skin on off free range cob').split(' '),
);

const SAFE_RE = new RegExp(`\\b(${SAFE_PHRASES.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'g');

function isSafeWholeFood(s) {
  let found = false;
  const left = s.replace(SAFE_RE, () => {
    found = true;
    return ' ';
  });
  if (!found) return false;
  return left.split(' ').filter(Boolean).every((wd) => MODIFIERS.has(wd));
}

// Words in a name that carry no food meaning.
const NOISE = /\b(chopped|diced|sliced|minced|grated|large|small|medium|organic|boneless|skinless|finely|roughly|to taste|optional|tinned|canned|frozen|cooked|raw|halved|peeled|crushed|freshly|of|and|or|a|an|the|for|to|serve|garnish)\b/g;

export function classifyIngredient(rawName) {
  const name = normaliseName(rawName);
  const allergens = new Set();
  let matched = false;
  let rest = name;
  for (const [re, list] of EXCEPTIONS) {
    if (re.test(rest)) {
      matched = true;
      list.forEach((a) => allergens.add(a));
      rest = rest.replace(new RegExp(re.source, 'g'), ' ');
    }
  }
  for (const [re, list] of RULES) {
    if (re.test(rest)) {
      matched = true;
      list.forEach((a) => allergens.add(a));
    }
  }
  if (matched) return { name, allergens: [...allergens].sort(), status: 'known', source: 'Scran allergen rules' };
  const stripped = rest.replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
  if (stripped === '' || isSafeWholeFood(stripped)) {
    return { name, allergens: [], status: 'known', source: 'Scran allergen rules' };
  }
  return { name, allergens: [], status: 'unknown', source: 'none' };
}

// Diet checks. Meat words are checked after removing words that only look like meat.
const NOT_MEAT = w('kidney beans?|red kidney beans|goats cheese|goat cheese|cauliflower steaks?|veggie mince|vegetarian mince|quorn|mushroom stock|vegetable stock|vegetable broth|meat free|plant based');
const MEAT = w('chicken|beef|pork|lamb|mutton|bacon|ham|gammon|sausages?|chipolatas?|turkey|duck|goose|veal|venison|mince|minced beef|chorizo|salami|pepperoni|prosciutto|parma ham|pancetta|lardons|steak|sirloin|brisket|ribs|oxtail|liver|kidneys?|gelatine|gelatin|lard|suet|meatballs|burgers?|rabbit|pheasant|goat|black pudding|haggis|chicken stock|beef stock|bone broth');
const PORK = w('pork|bacon|ham|gammon|sausages?|chipolatas?|chorizo|salami|pepperoni|prosciutto|parma ham|pancetta|lardons|lard|black pudding');
const ALCOHOL = w('wine|red wine|white wine|beer|ale|stout|lager|cider|sherry|port|marsala|brandy|rum|vodka|whisky|whiskey|bourbon|mirin|shaoxing wine|rice wine|kirsch|liqueur');
const ANIMAL_RENNET = w('parmesan|pecorino|grana padano|gorgonzola');

export function dietConflict(rawName, diet, allergens = classifyIngredient(rawName).allergens) {
  if (!diet || diet === 'none') return null;
  const name = normaliseName(rawName).replace(new RegExp(NOT_MEAT.source, 'g'), ' ');
  const meat = MEAT.test(name);
  const seafood = allergens.some((a) => a === 'fish' || a === 'crustaceans' || a === 'molluscs');
  if (diet === 'pescatarian' && meat) return 'meat';
  if (diet === 'vegetarian' || diet === 'vegan') {
    if (meat) return 'meat';
    if (seafood) return 'fish or seafood';
    if (ANIMAL_RENNET.test(name)) return 'animal rennet';
  }
  if (diet === 'vegan') {
    if (allergens.includes('milk')) return 'dairy';
    if (allergens.includes('eggs')) return 'egg';
    if (/\bhoney\b/.test(name)) return 'honey';
  }
  if (diet === 'halal') {
    if (PORK.test(name)) return 'pork';
    if (ALCOHOL.test(name)) return 'alcohol';
    if (/\bgelatine?\b/.test(name)) return 'gelatine';
  }
  return null;
}

// The filter. `lookup(name)` returns { allergens, status, source } for an ingredient; it defaults to
// the rule classifier, and the route layer passes one that consults the Open Food Facts cache too.
export function safetyFilter(recipes, { allergies = [], diet = 'none' } = {}, lookup = classifyIngredient) {
  const restricted = allergies.length > 0 || (diet && diet !== 'none');
  const safe = [];
  const excluded = [];
  for (const recipe of recipes) {
    const reasons = [];
    for (const ing of recipe.ingredients) {
      const info = lookup(ing.name);
      const hits = info.allergens.filter((a) => allergies.includes(a));
      for (const a of hits) reasons.push({ ingredient: ing.name, type: 'allergen', detail: a });
      const conflict = dietConflict(ing.name, diet, info.allergens);
      if (conflict) reasons.push({ ingredient: ing.name, type: 'diet', detail: conflict });
      if (restricted && info.status !== 'known' && hits.length === 0 && !conflict) {
        reasons.push({ ingredient: ing.name, type: 'unverified', detail: 'no allergen data' });
      }
    }
    if (reasons.length === 0) safe.push(recipe);
    else excluded.push({ recipe, reasons });
  }
  return { safe, excluded };
}

// Allergen summary for one recipe (for display).
export function recipeAllergens(recipe, lookup = classifyIngredient) {
  const set = new Set();
  let unknown = 0;
  for (const ing of recipe.ingredients) {
    const info = lookup(ing.name);
    info.allergens.forEach((a) => set.add(a));
    if (info.status !== 'known') unknown += 1;
  }
  return { allergens: [...set].sort(), unverifiedIngredients: unknown };
}

// Map Open Food Facts allergen tags to our keys.
const OFF_TAGS = {
  'en:gluten': 'gluten',
  'en:milk': 'milk',
  'en:eggs': 'eggs',
  'en:fish': 'fish',
  'en:crustaceans': 'crustaceans',
  'en:molluscs': 'molluscs',
  'en:peanuts': 'peanuts',
  'en:nuts': 'nuts',
  'en:sesame-seeds': 'sesame',
  'en:soybeans': 'soya',
  'en:celery': 'celery',
  'en:mustard': 'mustard',
  'en:lupin': 'lupin',
  'en:sulphur-dioxide-and-sulphites': 'sulphites',
};

export function allergensFromOffTags(tags = []) {
  return [...new Set(tags.map((t) => OFF_TAGS[t]).filter(Boolean))].sort();
}
