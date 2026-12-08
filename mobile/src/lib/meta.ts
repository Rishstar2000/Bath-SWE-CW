// Mirrors backend/src/services/food/{allergens,catalogue}.js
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
export const allergenLabel = (k: string) => ALLERGENS.find((a) => a.key === k)?.label ?? k;

export const DIETS = [
  { key: 'none', label: 'No restrictions' },
  { key: 'vegetarian', label: 'Vegetarian' },
  { key: 'vegan', label: 'Vegan' },
  { key: 'pescatarian', label: 'Pescatarian' },
  { key: 'halal', label: 'Halal' },
];

export const CHAINS = [
  { key: 'aldi', name: 'Aldi' },
  { key: 'lidl', name: 'Lidl' },
  { key: 'asda', name: 'Asda' },
  { key: 'morrisons', name: 'Morrisons' },
  { key: 'tesco', name: 'Tesco' },
  { key: 'sainsburys', name: "Sainsbury's" },
  { key: 'coop', name: 'Co-op' },
  { key: 'waitrose', name: 'Waitrose' },
  { key: 'mands', name: 'M&S' },
];
export const chainName = (k?: string | null) => CHAINS.find((c) => c.key === k)?.name ?? 'Any shop';

// NFR-4: shown wherever Scran makes a food or health recommendation.
export const NOT_MEDICAL =
  "Scran's suggestions are guidance, not medical or dietary advice. If you have a medical condition or a serious allergy, check with your GP or a dietitian, and always read the label on the pack.";
