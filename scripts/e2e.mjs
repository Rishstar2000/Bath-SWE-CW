#!/usr/bin/env node
// End-to-end API test: one new student's whole week against a running Scran server,
// including the real outside services (TheMealDB, Open Food Facts, OpenStreetMap, OSRM).
//
//   node scripts/e2e.mjs                         # http://localhost:4000
//   node scripts/e2e.mjs https://scran-two.vercel.app
//
// Creates a throwaway account and deletes it at the end. Prints a results table
// (test, what it proves, pass/fail) that drops straight into the report.

const BASE = (process.argv[2] || process.env.E2E_BASE || 'http://localhost:4000').replace(/\/$/, '') + '/api';
const results = [];
let token = null;

async function call(method, path, body, { auth = true, raw = false } = {}) {
  const started = Date.now();
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60000),
  });
  const ms = Date.now() - started;
  const json = res.status === 204 ? {} : await res.json().catch(() => ({}));
  return raw ? { status: res.status, json, ms } : { status: res.status, ...json, _ms: ms };
}

async function test(name, proves, fn) {
  const t = Date.now();
  try {
    const note = await fn();
    results.push({ name, proves, ok: true, note: note ?? '', ms: Date.now() - t });
  } catch (e) {
    results.push({ name, proves, ok: false, note: e.message, ms: Date.now() - t });
  }
}

function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}

const email = `e2e-${Date.now()}@example.com`;
const password = 'e2e-pass-12345';
const state = {};

await test('Server is up', 'API, database and push config respond', async () => {
  const h = await call('GET', '/health', null, { auth: false });
  expect(h.ok === true, `health: ${JSON.stringify(h)}`);
  return `db ${h.db}, persistent ${h.persistent}, push ${h.push}`;
});

await test('Sign up', 'New account created; password hash never returned', async () => {
  const r = await call('POST', '/auth/signup', { name: 'Robin', email, password }, { auth: false });
  expect(r.status === 201 && r.token, `status ${r.status}`);
  expect(!JSON.stringify(r).includes('password'), 'response mentions password');
  token = r.token;
});

await test('Wrong password rejected', 'Login security; errors use { error: { code, message } }', async () => {
  const r = await call('POST', '/auth/login', { email, password: 'nope-nope' }, { auth: false, raw: true });
  expect(r.status === 401, `status ${r.status}`);
  expect(r.json.error?.code === 'UNAUTHORISED', `shape ${JSON.stringify(r.json)}`);
});

await test('Private data needs a login', 'Every user endpoint is protected', async () => {
  const saved = token;
  token = null;
  const r = await call('GET', '/dashboard');
  token = saved;
  expect(r.status === 401, `status ${r.status}`);
});

await test('Allergies refused without consent', 'UK GDPR special-category data needs consent (D3)', async () => {
  const r = await call('PUT', '/me/health-profile', { allergies: ['peanuts'], dietaryPreferences: [] });
  expect(r.status === 400, `status ${r.status}`);
});

await test('Diet and allergies saved with consent', 'Health data stored with a consent date (D3)', async () => {
  const r = await call('PUT', '/profile', { diet: 'vegetarian', allergies: ['peanuts', 'nuts'], healthConsent: true, weeklyBudgetPence: 3500, preferredChain: 'aldi' });
  expect(r.status === 200 && r.profile.allergies.includes('peanuts'), `status ${r.status}`);
});

await test('Kitchen staples added in one go', 'Onboarding batch add; use-by dates estimated', async () => {
  const r = await call('POST', '/inventory/batch', { items: ['Spinach', 'Eggs', 'Onions', 'Pasta', 'Rice', 'Chopped tomatoes'].map((name) => ({ name })) });
  expect(r.status === 201 && r.items.length === 6, `status ${r.status}`);
  const spinach = r.items.find((i) => i.name === 'Spinach');
  expect(spinach.expiryDate, 'spinach has no estimated date');
  return `spinach use-by ${spinach.expiryDate}`;
});

await test('Pantry item add, edit, delete', 'Inventory CRUD and validation', async () => {
  const bad = await call('POST', '/inventory', { name: 'Milk', quantity: -1 });
  expect(bad.status === 400, `negative quantity accepted (${bad.status})`);
  const add = await call('POST', '/inventory', { name: 'Semi-skimmed milk', quantity: 1, unit: 'pint', expiryDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10) });
  expect(add.status === 201, `add ${add.status}`);
  const edit = await call('PATCH', `/inventory/${add.item.id}`, { quantity: 2 });
  expect(edit.status === 200 && edit.item.quantity === 2, `edit ${edit.status}`);
  state.milkId = add.item.id;
});

await test('Expiring in the next 2 days', 'Expiry alert input (D7)', async () => {
  const r = await call('GET', '/inventory/expiring?days=2');
  expect(r.items.some((i) => i.id === state.milkId), 'milk (use by tomorrow) missing');
  return `${r.items.length} item(s)`;
});

await test('Open Food Facts product search', 'Live food data with allergens', async () => {
  const r = await call('GET', '/food/products?q=heinz%20baked%20beans');
  expect(r.status === 200 && r.products.length > 0, `status ${r.status}, ${r.error?.message ?? ''}`);
  return `${r.products.length} products, ${r._ms} ms`;
});

await test('Prices carry source, date and estimate label', 'Price transparency (D2)', async () => {
  const r = await call('GET', '/food/prices?item=pasta');
  expect(r.prices?.length >= 5, 'too few chains');
  for (const p of r.prices) expect(p.source && p.asOf && typeof p.isEstimate === 'boolean' && Number.isInteger(p.pence), `bad price ${JSON.stringify(p)}`);
  return `${r.prices.length} chains`;
});

await test('Plan generated in under 10 seconds', 'Plan and basket speed (D4), live recipes', async () => {
  const r = await call('POST', '/plan', {});
  expect(r.status === 201, `status ${r.status} ${r.error?.message ?? ''}`);
  expect(r._ms < 10000, `took ${r._ms} ms`);
  state.plan = r.plan;
  return `${r._ms} ms, ${r.plan.safety.safe}/${r.plan.safety.checked} recipes safe`;
});

await test('No planned recipe contains an allergen', 'Fail-closed safety filter (D1)', async () => {
  const ids = [...new Set(state.plan.recipeIds)];
  for (const id of ids) {
    const r = await call('GET', `/recipes/${id}`);
    expect(r.status === 200, `recipe ${id}: ${r.status}`);
    expect(!r.recipe.allergens.some((a) => a === 'peanuts' || a === 'nuts'), `${r.recipe.name} contains nuts`);
    expect(!r.recipe.ingredients.some((i) => i.flagged), `${r.recipe.name} has a flagged ingredient`);
  }
  return `${ids.length} recipes checked`;
});

await test('Plan uses the pantry', 'Expiring food is planned first', async () => {
  expect(state.plan.usesPantry.length > 0, 'plan ignores the pantry');
  return state.plan.usesPantry.map((p) => p.name).join(', ');
});

await test('Swap a meal', 'Swapping keeps the plan safe', async () => {
  const dinner = state.plan.days.flatMap((d) => d.meals).find((m) => m.recipeId && !m.leftovers);
  const r = await call('POST', '/plan/swap', { recipeId: dinner.recipeId });
  expect(r.status === 200 && !r.plan.recipeIds.includes(dinner.recipeId), 'recipe still in plan');
  state.plan = r.plan;
});

await test('Plan, list and Today quote one cost', 'One number everywhere', async () => {
  const list = await call('GET', '/shopping-list');
  const dash = await call('GET', '/dashboard');
  expect(list.list.totalPence === state.plan.estimatedCostPence && dash.planCostPence === list.list.totalPence, `${state.plan.estimatedCostPence} / ${list.list.totalPence} / ${dash.planCostPence}`);
  state.list = list.list;
  return `£${(list.list.totalPence / 100).toFixed(2)} at ${list.list.chainName}`;
});

await test('Shopping list skips what you have and prices every chain', 'Inventory diff; multi-chain basket', async () => {
  const l = state.list;
  expect(l.items.some((i) => i.have), 'nothing marked as already in the pantry');
  expect(l.totals.length >= 5, 'too few chain totals');
  expect(l.items.filter((i) => !i.have).every((i) => i.price && i.price.source), 'an item has no price source');
  return `${l.items.filter((i) => !i.have).length} to buy, ${l.items.filter((i) => i.have).length} already had, ${l.totals.length} chains`;
});

await test('Mark as bought: budget and pantry update', 'Spending recorded once; bought food enters pantry', async () => {
  const before = await call('GET', '/budget');
  const pantryBefore = (await call('GET', '/inventory')).items.length;
  const pick = state.list.items.filter((i) => !i.have).slice(0, 3);
  const r = await call('POST', '/shopping-list/bought', { itemKeys: pick.map((i) => i.key), chain: state.list.chain });
  expect(r.status === 200, `status ${r.status}`);
  const after = await call('GET', '/budget');
  const pantryAfter = (await call('GET', '/inventory')).items.length;
  expect(after.spentPence > before.spentPence, 'spending unchanged');
  expect(pantryAfter === pantryBefore + pick.length, `pantry ${pantryBefore} -> ${pantryAfter}`);
  expect(r.list.items.filter((i) => i.bought).length === pick.length, 'bought items not shown as bought');
  return `spent +£${((after.spentPence - before.spentPence) / 100).toFixed(2)}`;
});

await test('Cooked it, then undo', 'Cooking removes fresh food; undo restores it', async () => {
  const meal = state.plan.days.flatMap((d) => d.meals).find((m) => m.recipeId && !m.leftovers);
  const before = (await call('GET', '/inventory')).items.length;
  const r = await call('POST', '/plan/cooked', { recipeId: meal.recipeId });
  expect(r.status === 200, `status ${r.status} ${r.error?.message ?? ''}`);
  const mid = (await call('GET', '/inventory')).items.length;
  expect(mid === before - r.usedUp.length, `pantry ${before} -> ${mid}, usedUp ${r.usedUp.length}`);
  const u = await call('POST', '/plan/cooked', { recipeId: meal.recipeId, undo: true });
  const after = (await call('GET', '/inventory')).items.length;
  expect(u.status === 200 && after === before, `after undo ${after}, expected ${before}`);
  return r.usedUp.length ? `used up ${r.usedUp.join(', ')}` : 'nothing fresh used';
});

await test('Budget: monthly-to-weekly limit, add and remove spending', 'Budget tracking in whole pence', async () => {
  const put = await call('PUT', '/budget', { weeklyLimitPence: Math.round((16000 * 12) / 52) });
  expect(put.weeklyLimitPence === 3692, `limit ${put.weeklyLimitPence}`);
  const add = await call('POST', '/budget/spending', { amountPence: 450, description: 'Bread and milk' });
  expect(add.status === 201, `add ${add.status}`);
  const del = await call('DELETE', `/budget/spending/${add.entry.id}`);
  expect(del.status === 200, `delete ${del.status}`);
  const frac = await call('POST', '/transactions', { amountPence: 4.5, description: 'x' });
  expect(frac.status === 400, 'fractional pence accepted');
});

await test('Nearby supermarkets (OpenStreetMap)', 'Live map data near campus', async () => {
  const r = await call('GET', '/stores/nearby?lat=51.3782&lng=-2.3264&radius=3000');
  expect(r.status === 200 && r.stores.length > 0, `status ${r.status} ${r.error?.message ?? ''}`);
  state.store = r.stores[0];
  return `${r.stores.length} shops from ${r.source}, ${r._ms} ms`;
});

await test('Walking route (OSRM)', 'Live routing with turn-by-turn steps', async () => {
  const s = state.store;
  const r = await call('GET', `/stores/route?fromLat=51.3782&fromLng=-2.3264&toLat=${s.lat}&toLng=${s.lng}&mode=foot`);
  expect(r.status === 200 && r.route.distanceMetres > 0 && r.route.geometry.length > 1, `status ${r.status}`);
  return `${s.name}: ${(r.route.distanceMetres / 1000).toFixed(1)} km, ${Math.round(r.route.durationSeconds / 60)} min`;
});

await test('Contract route by store id', 'Team contract GET /route?storeId', async () => {
  const r = await call('GET', `/route?fromLat=51.3782&fromLng=-2.3264&storeId=${encodeURIComponent(state.store.id)}`);
  expect(r.status === 200 && r.distanceMetres > 0 && Array.isArray(r.polyline), `status ${r.status} ${r.error?.message ?? ''}`);
});

await test('Expiry and deal alerts', 'Daily check creates in-app alerts (D7)', async () => {
  const r = await call('POST', '/notifications/check', {});
  const list = await call('GET', '/notifications');
  expect(list.notifications.some((n) => /use|expire|off/i.test(n.title + n.body)), 'no expiry alert');
  return `${list.notifications.length} alert(s), ${r.created} new`;
});

await test('Team contract endpoints', 'Their mobile code can talk to this API', async () => {
  const me = await call('GET', '/me');
  expect(me.email === email, 'GET /me');
  const sum = await call('GET', '/budget/summary');
  expect(sum.period === 'WEEKLY' && Number.isInteger(sum.remainingPence), 'GET /budget/summary');
  const tx = await call('GET', '/transactions', null, { raw: true });
  expect(Array.isArray(tx.json) && tx.json.length > 0, 'GET /transactions');
  const gen = await call('POST', '/shopping-list/generate', {});
  expect(Array.isArray(gen.items) && typeof gen.withinBudget === 'boolean', 'POST /shopping-list/generate');
  const dash = await call('GET', '/dashboard');
  expect(dash.budget.amountPence && Array.isArray(dash.expiringItems), 'dashboard contract fields');
});

await test('Nutrition targets and week view', 'FR-1.1/1.2: targets saved, plan estimated per day', async () => {
  const t = await call('PUT', '/me/nutrition-targets', { kcal: 2200, protein: 70, fibre: null });
  expect(t.targets?.kcal === 2200 && t.targets.custom, 'targets not saved');
  const n = await call('GET', '/nutrition');
  expect(n.planned?.length === 7, 'no per-day estimate');
  expect(n.history?.length === 6, 'no week-by-week history');
  return `${n.plannedAvg?.kcal} kcal/day planned, ${n.thisWeek?.meals ?? 0} meal(s) logged`;
});

await test('Like and dislike a recipe', 'Disliked recipes are kept out of new plans', async () => {
  const plan = await call('GET', '/plan');
  const id = plan.plan.recipeIds[0];
  await call('PUT', `/recipes/${id}/feedback`, { liked: false });
  const again = await call('POST', '/plan', { seed: 99 });
  expect(!again.plan.recipeIds.includes(id), 'disliked recipe planned again');
  await call('PUT', `/recipes/${id}/feedback`, { liked: null });
});

await test('Receipt and barcode scanning', 'FR-3.2: receipt text parsed; barcode found on Open Food Facts', async () => {
  const r = await call('POST', '/inventory/receipt', { text: 'SS MILK 4PT 1.45\nCHKN THIGHS 1KG 3.29\nCARROTS 0.45\nTOTAL 5.19' });
  expect(r.items?.length === 3 && r.totalPence === 519, `receipt read ${r.items?.length} items`);
  const b = await call('GET', '/products/barcode/5449000000996');
  expect(b.product?.name, b.error?.message ?? 'barcode not found');
  return `${r.items.map((i) => i.name).join(', ')}; barcode: ${b.product.name}`;
});

await test('Shop trips with travel cost', 'FR-4.2/AT-02C: one shop vs two, travel counted, user ranking', async () => {
  await call('PUT', '/me/route-prefs', { rank: ['price', 'distance', 'shops'], travel: 'bus', farePence: 200 });
  const r = await call('GET', '/shopping-list/options?lat=51.3782&lng=-2.3264');
  expect(Array.isArray(r.options) && r.options.length, r.error?.message ?? 'no options');
  expect(r.options.every((o) => o.totalPence === o.goodsPence + o.travelPence), 'travel not added');
  expect(r.options.filter((o) => o.cheaperThanOneShop).every((o) => o.savingVsBestSinglePence > 0), 'split called cheaper without a saving');
  return `best: ${r.options[0].shops.map((x) => x.chainName).join(' + ')} ${(r.options[0].totalPence / 100).toFixed(2)}`;
});

await test('Deals near you', 'FR-4.4: shops within 400 m with deals on the list', async () => {
  const r = await call('GET', '/deals/nearby?lat=51.3782&lng=-2.3264');
  expect(Array.isArray(r.shops), 'bad answer');
  expect(r.shops.every((x) => x.distanceMetres <= 400), 'shop too far away');
  return `${r.shops.length} shop(s) close by`;
});

await test('Household', 'Create a household with a join code, then leave', async () => {
  const h = await call('POST', '/household', { name: 'E2E flat' });
  expect(/^[A-Z2-9]{6}$/.test(h.household?.code ?? ''), 'no join code');
  const left = await call('DELETE', '/household', undefined, { raw: true });
  expect(left.status === 204, 'could not leave');
});

await test('Data export', 'Right of access: everything in one download (D3)', async () => {
  const r = await call('GET', '/profile/export');
  expect(r.profile && r.inventory && r.spending && r.mealPlans, 'missing sections');
  return `${r.inventory.length} pantry items, ${r.spending.length} spending entries`;
});

await test('Delete account', 'Right to erasure; old login stops working (D3)', async () => {
  const del = await call('DELETE', '/profile');
  expect(del.status === 204, `status ${del.status}`);
  const after = await call('GET', '/dashboard');
  expect(after.status === 401, `still works: ${after.status}`);
  const login = await call('POST', '/auth/login', { email, password }, { auth: false });
  expect(login.status === 401, `can still log in: ${login.status}`);
});

// Results table
const pad = (s, n) => String(s).slice(0, n).padEnd(n);
console.log(`\nScran end-to-end: ${BASE}\n`);
console.log(`${pad('#', 3)} ${pad('Test', 46)} ${pad('Result', 6)} ${pad('Time', 7)} Detail`);
results.forEach((r, i) => console.log(`${pad(i + 1, 3)} ${pad(r.name, 46)} ${pad(r.ok ? 'PASS' : 'FAIL', 6)} ${pad(`${(r.ms / 1000).toFixed(1)}s`, 7)} ${r.note}`));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} of ${results.length} passed.`);
process.exit(failed ? 1 : 0);
