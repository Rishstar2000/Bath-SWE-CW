// Daily scheduled check (Background Worker): expiry alerts two days ahead (D7) and weekly deal alerts.
import { many } from '../db/index.js';
import { today, weekStart } from '../lib/dates.js';
import { getDiscounts } from '../services/food/prices.js';
import { getExpiringItems, expiryMessage, suggestRecipes } from '../services/notifications/expiry.js';
import { sendNotification } from '../services/notifications/push.js';
import { findInInventory, ingredientKey } from '../services/food/shoppingList.js';
import { listInventory } from './inventory.js';
import { currentPlan, safeRecipesFor } from './plan.js';
import { loadRecipes } from './recipes.js';
import { getProfile } from './profile.js';

export async function checkUser(userId, on = today()) {
  const results = [];
  const inventory = await listInventory(userId);
  const expiring = getExpiringItems(inventory, on, 2);
  const profile = await getProfile(userId);
  const plan = await currentPlan(userId);
  let ideas = [];
  if (expiring.length) {
    // FR-3.3: name recipes that use the food, from this week's plan first, always allergen-safe.
    const { safe } = await safeRecipesFor(profile).catch(() => ({ safe: [] }));
    const planned = plan && !plan.stale ? safe.filter((r) => plan.recipeIds.includes(r.id)) : [];
    const matches = (item, ingName) => Boolean(findInInventory(ingredientKey(ingName), ingName, [item]));
    ideas = suggestRecipes(expiring, { planned, safe, matches });
  }
  const msg = expiryMessage(expiring, ideas.map((r) => r.name));
  if (msg) results.push(await sendNotification(userId, { kind: 'expiry', ...msg, dedupeKey: `expiry:${on}`, url: ideas[0] ? `/recipe/${ideas[0].id}` : '/pantry' }));

  // Discount alert: deals this week on ingredients in the user's plan, at their usual chain.
  if (profile?.preferredChain && plan && !plan.stale) {
    const all = await loadRecipes().catch(() => []);
    const keys = new Set(plan.recipeIds.flatMap((id) => all.find((r) => r.id === id)?.ingredients.map((i) => ingredientKey(i.name)) ?? []));
    // Only deals on things the plan needs and the pantry does not already have.
    const deals = (await getDiscounts(profile.preferredChain)).filter((d) => keys.has(d.itemKey) && !findInInventory(d.itemKey, d.product, inventory));
    if (deals.length) {
      const top = deals.slice(0, 3).map((d) => `${d.product} ${d.discountPct}% off`).join(', ');
      results.push(
        await sendNotification(userId, {
          kind: 'deal',
          title: `${deals.length} deal${deals.length === 1 ? '' : 's'} on your list at ${deals[0].chainName}`,
          body: top,
          dedupeKey: `deals:${weekStart(on)}`,
          url: '/list',
        }),
      );
    }
  }
  return results;
}


export async function runDailyCheck(on = today()) {
  const users = await many('SELECT id FROM users');
  let created = 0;
  let pushed = 0;
  for (const u of users) {
    const res = await checkUser(u.id, on);
    created += res.filter((r) => r.created).length;
    pushed += res.reduce((s, r) => s + r.pushed, 0);
  }
  return { users: users.length, created, pushed, date: on };
}
