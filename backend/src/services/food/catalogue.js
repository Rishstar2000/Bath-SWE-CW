// Scran sample price dataset (constraint C1: the prototype uses labelled sample prices).
// Base prices are typical mid-market UK supermarket shelf prices in pence, collected as
// estimates for the prototype. Chain prices come from base x chain index, so every price is
// an *estimate* and is labelled as one (D2).
//
// Each entry: [key, display name, category, pack size, base pence, aliases]
// Aliases are matched as whole words against normalised ingredient names; the longest match wins.

export const SAMPLE_DATASET = {
  id: 'scran-sample-2026-12',
  label: 'Scran sample prices',
  asOf: '2026-12-01',
};

export const CHAINS = [
  { key: 'aldi', name: 'Aldi', index: 0.82 },
  { key: 'lidl', name: 'Lidl', index: 0.83 },
  { key: 'asda', name: 'Asda', index: 0.92 },
  { key: 'morrisons', name: 'Morrisons', index: 0.98 },
  { key: 'tesco', name: 'Tesco', index: 1.0 },
  { key: 'sainsburys', name: "Sainsbury's", index: 1.04 },
  { key: 'coop', name: 'Co-op', index: 1.15 },
  { key: 'waitrose', name: 'Waitrose', index: 1.22 },
  { key: 'mands', name: 'M&S', index: 1.25 },
];

export const SHELF_LIFE_DAYS = {
  produce: 7,
  herbs: 5,
  meat: 3,
  fish: 2,
  dairy: 10,
  eggs: 21,
  bakery: 5,
  frozen: 180,
  tins: 730,
  cupboard: 365,
  spices: 540,
  drinks: 30,
};

const RAW = [
  // Fruit and veg
  ['onion', 'Onions', 'produce', '1kg', 85, ['onion', 'onions', 'shallot', 'shallots', 'brown onion', 'white onion', 'yellow onion']],
  ['red-onion', 'Red onions', 'produce', '1kg', 95, ['red onion', 'red onions']],
  ['spring-onion', 'Spring onions', 'produce', 'bunch', 55, ['spring onion', 'spring onions', 'scallion', 'scallions', 'green onion', 'green onions']],
  ['garlic', 'Garlic', 'produce', '4 bulbs', 75, ['garlic', 'garlic clove', 'garlic cloves']],
  ['ginger', 'Fresh ginger', 'produce', '100g', 55, ['ginger', 'fresh ginger', 'root ginger']],
  ['potato', 'Potatoes', 'produce', '2.5kg', 175, ['potato', 'potatoes', 'new potatoes', 'baby potatoes', 'maris piper']],
  ['sweet-potato', 'Sweet potatoes', 'produce', '1kg', 125, ['sweet potato', 'sweet potatoes']],
  ['carrot', 'Carrots', 'produce', '1kg', 55, ['carrot', 'carrots']],
  ['tomato', 'Tomatoes', 'produce', '6 pack', 95, ['tomato', 'tomatoes', 'plum tomatoes']],
  ['cherry-tomato', 'Cherry tomatoes', 'produce', '250g', 95, ['cherry tomatoes', 'cherry tomato']],
  ['pepper', 'Mixed peppers', 'produce', '3 pack', 159, ['peppers', 'red pepper', 'green pepper', 'yellow pepper', 'bell pepper', 'capsicum']],
  ['chilli', 'Red chillies', 'produce', '50g', 55, ['chilli', 'chillies', 'chili', 'chilies', 'red chilli', 'green chilli', 'jalapeno', 'jalapeño']],
  ['mushroom', 'Mushrooms', 'produce', '300g', 99, ['mushroom', 'mushrooms', 'chestnut mushrooms', 'button mushrooms']],
  ['spinach', 'Spinach', 'produce', '240g', 125, ['spinach', 'baby spinach']],
  ['broccoli', 'Broccoli', 'produce', 'each', 69, ['broccoli', 'tenderstem']],
  ['cauliflower', 'Cauliflower', 'produce', 'each', 99, ['cauliflower']],
  ['courgette', 'Courgettes', 'produce', 'each', 49, ['courgette', 'courgettes', 'zucchini']],
  ['aubergine', 'Aubergine', 'produce', 'each', 79, ['aubergine', 'aubergines', 'eggplant']],
  ['cucumber', 'Cucumber', 'produce', 'each', 69, ['cucumber']],
  ['lettuce', 'Lettuce', 'produce', 'each', 65, ['lettuce', 'little gem', 'iceberg', 'romaine', 'salad leaves', 'rocket']],
  ['cabbage', 'Cabbage', 'produce', 'each', 69, ['cabbage', 'savoy cabbage', 'red cabbage']],
  ['leek', 'Leeks', 'produce', '2 pack', 99, ['leek', 'leeks']],
  ['celery', 'Celery', 'produce', 'each', 75, ['celery', 'celery stalk', 'celery sticks']],
  ['avocado', 'Avocado', 'produce', 'each', 85, ['avocado', 'avocados']],
  ['lemon', 'Lemons', 'produce', '4 pack', 110, ['lemon', 'lemons', 'lemon juice', 'lemon zest']],
  ['lime', 'Limes', 'produce', '4 pack', 110, ['lime', 'limes', 'lime juice']],
  ['banana', 'Bananas', 'produce', '5 pack', 89, ['banana', 'bananas']],
  ['apple', 'Apples', 'produce', '6 pack', 159, ['apple', 'apples', 'bramley apple']],
  ['orange', 'Oranges', 'produce', '4 pack', 150, ['orange', 'oranges']],
  ['berries', 'Mixed berries', 'produce', '150g', 200, ['strawberries', 'blueberries', 'raspberries', 'berries']],
  ['squash', 'Butternut squash', 'produce', 'each', 110, ['butternut squash', 'squash', 'pumpkin']],
  ['beansprouts', 'Beansprouts', 'produce', '300g', 75, ['beansprouts', 'bean sprouts']],
  ['green-beans', 'Green beans', 'produce', '200g', 99, ['green beans', 'fine beans', 'runner beans']],
  ['peas', 'Frozen peas', 'frozen', '1kg', 125, ['peas', 'frozen peas', 'garden peas']],
  ['olives', 'Pitted olives', 'tins', '340g', 110, ['olives', 'olive', 'black olives', 'green olives', 'kalamata olives', 'capers']],
  ['sweetcorn', 'Sweetcorn', 'tins', '326g', 65, ['sweetcorn', 'corn', 'sweet corn']],
  // Herbs
  ['coriander', 'Fresh coriander', 'herbs', '28g', 70, ['coriander', 'cilantro', 'coriander leaves']],
  ['parsley', 'Fresh parsley', 'herbs', '28g', 70, ['parsley', 'flat leaf parsley']],
  ['basil', 'Fresh basil', 'herbs', '28g', 85, ['basil', 'basil leaves']],
  ['mint', 'Fresh mint', 'herbs', '28g', 70, ['mint', 'mint leaves']],
  ['thyme', 'Thyme', 'herbs', '28g', 85, ['thyme']],
  ['rosemary', 'Rosemary', 'herbs', '28g', 85, ['rosemary']],
  ['dill', 'Dill', 'herbs', '28g', 85, ['dill']],
  // Meat
  ['chicken-breast', 'Chicken breast fillets', 'meat', '650g', 449, ['chicken breast', 'chicken breasts', 'chicken fillets', 'chicken']],
  ['chicken-thigh', 'Chicken thighs', 'meat', '1kg', 349, ['chicken thighs', 'chicken thigh', 'chicken legs', 'chicken drumsticks', 'chicken wings']],
  ['whole-chicken', 'Whole chicken', 'meat', '1.5kg', 450, ['whole chicken']],
  ['beef-mince', 'Beef mince 5% fat', 'meat', '500g', 349, ['minced beef', 'beef mince', 'ground beef', 'mince']],
  ['beef-steak', 'Beef steak', 'meat', '2 pack', 499, ['beef', 'steak', 'sirloin', 'rump steak', 'beef fillet', 'beef brisket', 'braising steak', 'stewing beef']],
  ['pork', 'Pork loin steaks', 'meat', '500g', 350, ['pork', 'pork chops', 'pork loin', 'pork belly', 'pork shoulder', 'pork tenderloin']],
  ['pork-mince', 'Pork mince', 'meat', '500g', 300, ['pork mince', 'minced pork', 'ground pork']],
  ['lamb', 'Lamb leg steaks', 'meat', '400g', 525, ['lamb', 'lamb shoulder', 'lamb leg', 'lamb chops', 'lamb loin']],
  ['lamb-mince', 'Lamb mince', 'meat', '500g', 475, ['lamb mince', 'minced lamb', 'ground lamb']],
  ['bacon', 'Smoked back bacon', 'meat', '300g', 225, ['bacon', 'pancetta', 'lardons', 'streaky bacon']],
  ['sausage', 'Pork sausages', 'meat', '8 pack', 225, ['sausage', 'sausages', 'chipolata', 'chipolatas']],
  ['ham', 'Cooked ham', 'meat', '125g', 150, ['ham', 'prosciutto', 'parma ham', 'gammon']],
  ['chorizo', 'Chorizo', 'meat', '225g', 200, ['chorizo', 'salami', 'pepperoni']],
  ['turkey', 'Turkey mince', 'meat', '500g', 375, ['turkey', 'turkey mince', 'turkey breast']],
  ['duck', 'Duck breasts', 'meat', '2 pack', 600, ['duck', 'duck breast', 'duck legs']],
  // Fish
  ['salmon', 'Salmon fillets', 'fish', '2 pack', 375, ['salmon', 'salmon fillet', 'salmon fillets', 'smoked salmon']],
  ['white-fish', 'Cod fillets', 'fish', '400g', 399, ['cod', 'haddock', 'white fish', 'pollock', 'hake', 'sea bass', 'tilapia', 'monkfish', 'fish']],
  ['tuna', 'Tuna chunks', 'tins', '145g', 99, ['tuna', 'tinned tuna', 'canned tuna']],
  ['prawns', 'King prawns', 'fish', '250g', 350, ['prawn', 'prawns', 'king prawns', 'shrimp', 'shrimps']],
  ['mackerel', 'Mackerel fillets', 'fish', '200g', 200, ['mackerel', 'smoked mackerel']],
  ['sardines', 'Sardines', 'tins', '120g', 80, ['sardines', 'sardine', 'anchovy', 'anchovies', 'anchovy fillet']],
  ['mussels', 'Mussels', 'fish', '500g', 350, ['mussels', 'clams', 'squid', 'scallops', 'oysters']],
  // Dairy and eggs
  ['milk', 'Semi-skimmed milk', 'dairy', '4 pints', 155, ['milk', 'whole milk', 'semi skimmed milk', 'skimmed milk']],
  ['butter', 'Butter', 'dairy', '250g', 225, ['butter', 'unsalted butter', 'salted butter']],
  ['cheddar', 'Mature cheddar', 'dairy', '400g', 325, ['cheddar', 'cheddar cheese', 'cheese', 'grated cheese', 'red leicester', 'gruyere', 'gruyère', 'monterey jack', 'emmental']],
  ['parmesan', 'Italian hard cheese', 'dairy', '180g', 250, ['parmesan', 'parmesan cheese', 'pecorino', 'grana padano']],
  ['mozzarella', 'Mozzarella', 'dairy', '125g', 65, ['mozzarella', 'mozzarella ball', 'burrata']],
  ['feta', 'Feta', 'dairy', '200g', 135, ['feta', 'feta cheese', 'goats cheese', 'halloumi', 'paneer', 'ricotta']],
  ['cream', 'Double cream', 'dairy', '300ml', 135, ['cream', 'double cream', 'single cream', 'heavy cream', 'whipping cream']],
  ['creme-fraiche', 'Crème fraîche', 'dairy', '300ml', 110, ['creme fraiche', 'crème fraîche', 'sour cream', 'soured cream']],
  ['cream-cheese', 'Soft cheese', 'dairy', '180g', 115, ['cream cheese', 'soft cheese', 'mascarpone']],
  ['yogurt', 'Greek-style yogurt', 'dairy', '500g', 125, ['yogurt', 'yoghurt', 'greek yogurt', 'natural yogurt', 'greek yoghurt', 'natural yoghurt']],
  ['eggs', 'Free-range eggs', 'eggs', '12 pack', 299, ['egg', 'eggs', 'egg yolk', 'egg yolks', 'egg white', 'egg whites']],
  // Bakery
  ['bread', 'Wholemeal loaf', 'bakery', '800g', 125, ['bread', 'loaf', 'breadcrumbs', 'bread crumbs', 'baguette', 'ciabatta', 'sourdough', 'pitta', 'naan', 'buns', 'bun', 'rolls', 'english muffins']],
  ['wraps', 'Tortilla wraps', 'bakery', '8 pack', 125, ['tortilla', 'tortillas', 'wraps', 'flour tortillas', 'corn tortillas', 'taco shells']],
  ['pastry', 'Puff pastry', 'dairy', '320g', 150, ['puff pastry', 'shortcrust pastry', 'filo pastry', 'pastry']],
  // Cupboard
  ['rice', 'Long grain rice', 'cupboard', '1kg', 129, ['rice', 'long grain rice', 'white rice', 'brown rice', 'jasmine rice']],
  ['basmati', 'Basmati rice', 'cupboard', '1kg', 225, ['basmati', 'basmati rice']],
  ['risotto-rice', 'Arborio rice', 'cupboard', '500g', 150, ['arborio', 'arborio rice', 'risotto rice', 'paella rice']],
  ['pasta', 'Penne pasta', 'cupboard', '500g', 75, ['pasta', 'penne', 'fusilli', 'rigatoni', 'farfalle', 'macaroni', 'orzo', 'conchiglie', 'tagliatelle', 'pappardelle', 'lasagne sheets', 'lasagne']],
  ['spaghetti', 'Spaghetti', 'cupboard', '500g', 75, ['spaghetti', 'linguine', 'fettuccine']],
  ['noodles', 'Egg noodles', 'cupboard', '250g', 125, ['noodles', 'egg noodles', 'rice noodles', 'udon noodles', 'ramen noodles', 'soba noodles', 'vermicelli']],
  ['couscous', 'Couscous', 'cupboard', '500g', 99, ['couscous', 'bulgur wheat', 'quinoa']],
  ['flour', 'Plain flour', 'cupboard', '1.5kg', 99, ['flour', 'plain flour', 'all purpose flour', 'self raising flour', 'self-raising flour', 'strong white bread flour']],
  ['cornflour', 'Cornflour', 'cupboard', '500g', 109, ['cornflour', 'cornstarch', 'corn starch']],
  ['oats', 'Porridge oats', 'cupboard', '1kg', 99, ['oats', 'rolled oats', 'porridge oats']],
  ['sugar', 'Granulated sugar', 'cupboard', '1kg', 115, ['sugar', 'caster sugar', 'granulated sugar', 'icing sugar', 'white sugar']],
  ['brown-sugar', 'Light brown sugar', 'cupboard', '500g', 135, ['brown sugar', 'light brown sugar', 'dark brown sugar', 'muscovado sugar', 'demerara sugar', 'muscovado']],
  ['honey', 'Clear honey', 'cupboard', '340g', 199, ['honey', 'maple syrup', 'golden syrup', 'syrup']],
  ['olive-oil', 'Olive oil', 'cupboard', '500ml', 450, ['olive oil', 'extra virgin olive oil']],
  ['veg-oil', 'Vegetable oil', 'cupboard', '1l', 199, ['oil', 'vegetable oil', 'sunflower oil', 'rapeseed oil', 'groundnut oil', 'canola oil', 'cooking oil']],
  ['sesame-oil', 'Toasted sesame oil', 'cupboard', '150ml', 199, ['sesame oil', 'toasted sesame oil']],
  ['stock', 'Stock cubes', 'cupboard', '10 pack', 85, ['stock', 'stock cube', 'stock cubes', 'chicken stock', 'beef stock', 'vegetable stock', 'fish stock', 'bouillon', 'broth', 'chicken broth', 'beef broth', 'vegetable broth']],
  ['soy-sauce', 'Soy sauce', 'cupboard', '150ml', 109, ['soy sauce', 'dark soy sauce', 'light soy sauce', 'tamari']],
  ['worcestershire', 'Worcestershire sauce', 'cupboard', '150ml', 125, ['worcestershire sauce', 'worcestershire']],
  ['fish-sauce', 'Fish sauce', 'cupboard', '150ml', 150, ['fish sauce', 'oyster sauce']],
  ['vinegar', 'Vinegar', 'cupboard', '350ml', 69, ['vinegar', 'white wine vinegar', 'red wine vinegar', 'cider vinegar', 'balsamic vinegar', 'rice vinegar', 'malt vinegar']],
  ['mustard', 'Dijon mustard', 'cupboard', '185g', 99, ['mustard', 'dijon mustard', 'english mustard', 'wholegrain mustard', 'mustard seeds']],
  ['mayonnaise', 'Mayonnaise', 'cupboard', '400ml', 150, ['mayonnaise', 'mayo']],
  ['ketchup', 'Tomato ketchup', 'cupboard', '460g', 150, ['ketchup', 'tomato ketchup', 'bbq sauce', 'barbecue sauce', 'brown sauce']],
  ['hot-sauce', 'Hot sauce', 'cupboard', '150ml', 150, ['hot sauce', 'sriracha', 'tabasco', 'chilli sauce', 'sweet chilli sauce']],
  ['peanut-butter', 'Peanut butter', 'cupboard', '340g', 199, ['peanut butter']],
  ['tahini', 'Tahini', 'cupboard', '300g', 225, ['tahini']],
  ['tinned-tomatoes', 'Chopped tomatoes', 'tins', '400g', 49, ['chopped tomatoes', 'tinned tomatoes', 'canned tomatoes', 'plum tomatoes tin', 'crushed tomatoes']],
  ['passata', 'Passata', 'tins', '500g', 59, ['passata', 'tomato sauce', 'tomato pasta sauce']],
  ['tomato-puree', 'Tomato purée', 'tins', '200g', 65, ['tomato puree', 'tomato purée', 'tomato paste']],
  ['coconut-milk', 'Coconut milk', 'tins', '400ml', 109, ['coconut milk', 'coconut cream']],
  ['chickpeas', 'Chickpeas', 'tins', '400g', 55, ['chickpeas', 'chick peas', 'garbanzo beans']],
  ['kidney-beans', 'Red kidney beans', 'tins', '400g', 55, ['kidney beans', 'red kidney beans', 'black beans', 'cannellini beans', 'butter beans', 'borlotti beans', 'pinto beans', 'haricot beans', 'beans']],
  ['baked-beans', 'Baked beans', 'tins', '415g', 55, ['baked beans']],
  ['lentils', 'Red lentils', 'cupboard', '500g', 125, ['lentils', 'red lentils', 'green lentils', 'puy lentils', 'dal', 'yellow split peas', 'split peas']],
  ['curry-paste', 'Curry paste', 'cupboard', '190g', 175, ['curry paste', 'thai red curry paste', 'thai green curry paste', 'red curry paste', 'green curry paste', 'tikka paste', 'korma paste', 'harissa', 'harissa paste', 'pesto', 'miso', 'miso paste', 'gochujang']],
  ['nuts', 'Mixed nuts', 'cupboard', '200g', 225, ['almonds', 'cashews', 'cashew nuts', 'walnuts', 'pecans', 'pine nuts', 'hazelnuts', 'pistachios', 'nuts', 'ground almonds', 'flaked almonds']],
  ['peanuts', 'Roasted peanuts', 'cupboard', '200g', 120, ['peanuts', 'peanut', 'roasted peanuts']],
  ['seeds', 'Sesame seeds', 'cupboard', '100g', 110, ['sesame seeds', 'sesame seed', 'sunflower seeds', 'pumpkin seeds', 'chia seeds']],
  ['raisins', 'Raisins', 'cupboard', '500g', 150, ['raisins', 'sultanas', 'currants', 'dates', 'dried apricots', 'dried fruit']],
  ['chocolate', 'Dark chocolate', 'cupboard', '100g', 125, ['chocolate', 'dark chocolate', 'milk chocolate', 'chocolate chips', 'cocoa', 'cocoa powder']],
  ['baking-powder', 'Baking powder', 'cupboard', '170g', 99, ['baking powder', 'bicarbonate of soda', 'baking soda', 'yeast', 'dried yeast']],
  ['vanilla', 'Vanilla extract', 'cupboard', '38ml', 199, ['vanilla', 'vanilla extract', 'vanilla essence', 'vanilla pod']],
  ['gelatine', 'Gelatine', 'cupboard', '12g', 150, ['gelatine', 'gelatin']],
  ['tofu', 'Firm tofu', 'dairy', '280g', 175, ['tofu', 'firm tofu', 'silken tofu', 'tempeh']],
  ['wine', 'Cooking wine', 'drinks', '75cl', 600, ['wine', 'red wine', 'white wine', 'dry white wine', 'sherry', 'marsala', 'mirin', 'rice wine', 'shaoxing wine', 'beer', 'ale', 'cider', 'stout', 'brandy', 'rum']],
  // Spices
  ['salt', 'Table salt', 'spices', '750g', 65, ['salt', 'sea salt', 'kosher salt', 'rock salt']],
  ['black-pepper', 'Black pepper', 'spices', '100g', 125, ['black pepper', 'ground black pepper', 'pepper', 'white pepper', 'peppercorns']],
  ['cumin', 'Ground cumin', 'spices', '40g', 110, ['cumin', 'ground cumin', 'cumin seeds']],
  ['paprika', 'Paprika', 'spices', '45g', 110, ['paprika', 'smoked paprika', 'sweet paprika', 'cayenne pepper', 'cayenne']],
  ['turmeric', 'Ground turmeric', 'spices', '40g', 110, ['turmeric', 'ground turmeric']],
  ['garam-masala', 'Garam masala', 'spices', '40g', 110, ['garam masala', 'curry powder', 'curry', 'tandoori masala', 'chaat masala', 'five spice', 'chinese five spice', 'ras el hanout', 'allspice', 'all spice', 'mixed spice']],
  ['chilli-powder', 'Chilli powder', 'spices', '40g', 110, ['chilli powder', 'chili powder', 'chilli flakes', 'red chilli flakes', 'chili flakes', 'red pepper flakes', 'crushed red pepper']],
  ['cinnamon', 'Ground cinnamon', 'spices', '40g', 110, ['cinnamon', 'ground cinnamon', 'cinnamon stick', 'nutmeg', 'ground nutmeg', 'cloves', 'cardamom', 'star anise', 'ground ginger']],
  ['dried-herbs', 'Dried mixed herbs', 'spices', '15g', 100, ['oregano', 'dried oregano', 'mixed herbs', 'dried thyme', 'bay leaf', 'bay leaves', 'italian seasoning', 'herbes de provence', 'sage', 'tarragon', 'fennel seeds', 'coriander seeds', 'ground coriander', 'fenugreek', 'saffron', 'sumac', 'za atar', 'zaatar']],
];

const norm = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const CATALOGUE = RAW.map(([key, name, category, pack, basePence, aliases]) => ({
  key,
  name,
  category,
  pack,
  basePence,
  aliases: aliases.map(norm),
}));

const ALIAS_INDEX = CATALOGUE.flatMap((item) => item.aliases.map((alias) => ({ alias, item }))).sort(
  (a, b) => b.alias.length - a.alias.length,
);

export function normaliseName(s) {
  return norm(s);
}

// Words that never need buying.
const FREE = new Set(['water', 'boiling water', 'cold water', 'warm water', 'hot water', 'ice', 'ice cubes']);

export function isFreeIngredient(name) {
  return FREE.has(norm(name));
}

// Find the catalogue item for an ingredient name. Longest whole-word alias wins.
export function matchCatalogue(name) {
  const n = ` ${norm(name)} `;
  for (const { alias, item } of ALIAS_INDEX) {
    if (n.includes(` ${alias} `)) return item;
  }
  return null;
}

export function getCatalogueItem(key) {
  return CATALOGUE.find((i) => i.key === key) ?? null;
}

export function chainByKey(key) {
  return CHAINS.find((c) => c.key === key) ?? null;
}

// Map a store's brand/name (e.g. from OpenStreetMap) to a chain key.
export function chainFromBrand(brand) {
  const b = norm(brand || '');
  if (!b) return null;
  if (b.includes('aldi')) return 'aldi';
  if (b.includes('lidl')) return 'lidl';
  if (b.includes('asda')) return 'asda';
  if (b.includes('morrisons')) return 'morrisons';
  if (b.includes('tesco')) return 'tesco';
  if (b.includes('sainsbury')) return 'sainsburys';
  if (b.includes('co op') || b.includes('coop') || b.includes('co operative')) return 'coop';
  if (b.includes('waitrose')) return 'waitrose';
  if (b.includes('m s') || b.includes('marks')) return 'mands';
  return null;
}
