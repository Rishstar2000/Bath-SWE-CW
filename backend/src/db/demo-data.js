// Demo account so the team can try Scran straight away. Seeded only into an empty database.
// Dates are relative to today, so expiry alerts always have something to show.
import bcrypt from 'bcryptjs';
import { encryptJson } from '../lib/crypto.js';
import { addDays, today, weekStart } from '../lib/dates.js';

export const DEMO_EMAIL = 'demo@scran.app';
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'scran-demo-2026';

export const DEMO_USER_ID = '5c7a0000-0000-4000-8000-000000000001';

export async function seedDemo(db) {
  const { rows } = await db.query('SELECT count(*)::int AS n FROM users');
  if (rows[0].n > 0) return false;
  const t = today();
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  // Fixed id: on serverless previews each instance seeds its own copy, and a demo login
  // issued by one instance must still be valid on the next.
  const { rows: u } = await db.query('INSERT INTO users (id, email, password_hash, name) VALUES ($1,$2,$3,$4) RETURNING id', [DEMO_USER_ID, DEMO_EMAIL, hash, 'Sam']);
  const id = u[0].id;
  await db.query('INSERT INTO profiles (user_id, weekly_budget_pence, shopping_trips_per_week, meals_per_day, preferred_chain, cook_once_eat_twice) VALUES ($1, 3500, 1, 2, $2, true)', [id, 'aldi']);
  await db.query('INSERT INTO health_profiles (user_id, data_enc, consent_at) VALUES ($1, $2, now())', [id, encryptJson({ diet: 'none', allergies: ['peanuts', 'nuts'] })]);
  const pantry = [
    ['Semi-skimmed milk', 1, 'bottle, 4 pints', 'dairy', 1],
    ['Spinach', 1, 'bag', 'produce', 2],
    ['Chicken thighs', 500, 'g', 'meat', 2],
    ['Greek-style yogurt', 1, 'pot', 'dairy', 4],
    ['Mushrooms', 250, 'g', 'produce', 3],
    ['Free-range eggs', 6, 'eggs', 'eggs', 12],
    ['Carrots', 6, 'carrots', 'produce', 9],
    ['Onions', 4, 'onions', 'produce', 20],
    ['Garlic', 1, 'bulb', 'produce', 25],
    ['Basmati rice', 1, 'kg', 'cupboard', 300],
    ['Penne pasta', 500, 'g', 'cupboard', 280],
    ['Chopped tomatoes', 2, 'tins', 'tins', 500],
    ['Olive oil', 1, 'bottle', 'cupboard', 400],
    ['Plain flour', 1, 'kg', 'cupboard', null],
  ];
  for (const [name, q, unit, cat, days] of pantry) {
    await db.query('INSERT INTO inventory_items (user_id, name, quantity, unit, category, expiry_date) VALUES ($1,$2,$3,$4,$5,$6)', [id, name, q, unit, cat, days === null ? null : addDays(t, days)]);
  }
  const ws = weekStart(t);
  const spends = [
    [-49, 3120, 'Weekly shop', 'aldi'], [-42, 2875, 'Weekly shop', 'aldi'], [-35, 3410, 'Weekly shop', 'lidl'], [-33, 450, 'Meal deal', 'tesco'],
    [-28, 2990, 'Weekly shop', 'aldi'], [-21, 3650, 'Weekly shop', 'asda'], [-14, 2760, 'Weekly shop', 'aldi'], [-12, 395, 'Bread and milk', 'coop'],
    [-7, 3040, 'Weekly shop', 'aldi'],
  ];
  for (const [d, p, desc, chain] of spends) {
    await db.query('INSERT INTO spending (user_id, amount_pence, description, chain, spent_on) VALUES ($1,$2,$3,$4,$5)', [id, p, desc, chain, addDays(ws, d)]);
  }
  if (t > ws) await db.query('INSERT INTO spending (user_id, amount_pence, description, chain, spent_on) VALUES ($1,$2,$3,$4,$5)', [id, 640, 'Top-up shop', 'coop', ws]);
  return true;
}
