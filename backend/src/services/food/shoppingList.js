// Shopping list logic (pure). Recipe ingredients minus inventory, priced per chain, checked against budget.
// Input prices come from the Price Source Adapter, so every line keeps its source and date (D2).
import { classifyIngredient } from './allergens.js';
import { isFreeIngredient, matchCatalogue, normaliseName } from './catalogue.js';

export function ingredientKey(name) {
  const item = matchCatalogue(name);
  return item ? item.key : `x:${normaliseName(name)}`;
}

// Does the inventory already cover this ingredient?
export function findInInventory(key, name, inventory) {
  const n = normaliseName(name);
  return (
    inventory.find((inv) => {
      if (Number(inv.quantity) <= 0) return false;
      const invItem = matchCatalogue(inv.name);
      if (invItem && !key.startsWith('x:')) return invItem.key === key;
      const invName = normaliseName(inv.name);
      return invName === n || ` ${invName} `.includes(` ${n} `) || ` ${n} `.includes(` ${invName} `);
    }) || null
  );
}

/**
 * @param {object} args
 * @param {{id:string,name:string,ingredients:{name:string,measure:string}[]}[]} args.recipes
 * @param {{name:string,quantity:number}[]} args.inventory
 * @param {number} args.budgetPence  money left for this week
 * @param {Map<string,{item:object|null,prices:object[]}>} args.priceTable  key -> getPrices() result
 * @param {string} [args.chain]  chain to shop at; defaults to the cheapest total
 * @param {string[]} [args.allergies]
 * @param {Set<string>} [args.bought] item keys already marked bought this week
 */
export function buildShoppingList({ recipes, inventory = [], budgetPence, priceTable, chain, allergies = [], bought = new Set(), lookup = classifyIngredient }) {
  const lines = new Map();
  const excluded = [];
  for (const recipe of recipes) {
    for (const ing of recipe.ingredients) {
      if (isFreeIngredient(ing.name)) continue;
      const info = lookup(ing.name);
      const hits = info.allergens.filter((a) => allergies.includes(a));
      if (hits.length) {
        excluded.push({ name: ing.name, recipe: recipe.name, allergens: hits });
        continue;
      }
      const key = ingredientKey(ing.name);
      const line = lines.get(key) || { key, name: ing.name, recipes: [], measures: [] };
      if (!line.recipes.includes(recipe.name)) line.recipes.push(recipe.name);
      if (ing.measure) line.measures.push(ing.measure);
      lines.set(key, line);
    }
  }

  const items = [];
  for (const line of lines.values()) {
    // Bought this week beats 'in the pantry': buying it is what put it there.
    const have = bought.has(line.key) ? null : findInInventory(line.key, line.name, inventory);
    const priced = priceTable.get(line.key);
    const prices = priced?.prices ?? [];
    const cheapest = prices.reduce((a, b) => (!a || b.pence < a.pence ? b : a), null);
    items.push({
      ...line,
      name: priced?.item?.name ?? capitalise(line.name),
      pack: priced?.item?.pack ?? null,
      category: priced?.item?.category ?? 'other',
      have: Boolean(have),
      inventoryName: have?.name ?? null,
      bought: bought.has(line.key),
      prices,
      cheapest: cheapest ? { chain: cheapest.chain, chainName: cheapest.chainName, pence: cheapest.pence } : null,
    });
  }

  const toBuy = items.filter((i) => !i.have);
  const chainKeys = [...new Set(toBuy.flatMap((i) => i.prices.map((p) => p.chain)))];
  const totals = chainKeys
    .map((c) => {
      let pence = 0;
      let deals = 0;
      let live = 0;
      for (const i of toBuy) {
        const p = i.prices.find((x) => x.chain === c);
        if (!p) continue;
        pence += p.pence;
        if (p.discountPct) deals += 1;
        if (p.sourceType === 'live') live += 1;
      }
      const name = toBuy.find((i) => i.prices.some((p) => p.chain === c))?.prices.find((p) => p.chain === c)?.chainName;
      // live: how many of this shop's prices were read from its website, so a total made of real
      // prices isn't compared silently against totals made of estimates (D2).
      return { chain: c, chainName: name, pence, deals, live, items: toBuy.length };
    })
    .sort((a, b) => a.pence - b.pence);

  const chosen = totals.find((t) => t.chain === chain) ?? totals[0] ?? null;
  for (const i of items) {
    const p = chosen ? i.prices.find((x) => x.chain === chosen.chain) : null;
    i.price = p ?? null;
  }

  const totalPence = chosen?.pence ?? 0;
  const remainingToBuy = toBuy.filter((i) => !i.bought).reduce((s, i) => s + (i.price?.pence ?? 0), 0);
  const overBudget = totalPence > budgetPence;
  const mostExpensive = totals[totals.length - 1];

  items.sort((a, b) => Number(a.have) - Number(b.have) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  return {
    items,
    excluded,
    totals,
    chain: chosen?.chain ?? null,
    chainName: chosen?.chainName ?? null,
    totalPence,
    remainingToBuyPence: remainingToBuy,
    budgetPence,
    overBudget,
    overByPence: overBudget ? totalPence - budgetPence : 0,
    savingVsDearestPence: mostExpensive && chosen ? mostExpensive.pence - chosen.pence : 0,
    estimatedItems: toBuy.filter((i) => i.price?.isEstimate).length,
  };
}

function capitalise(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
