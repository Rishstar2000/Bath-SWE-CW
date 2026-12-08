import { one, query } from '../db/index.js';
import { decryptJson, encryptJson } from '../lib/crypto.js';

export async function getProfile(userId) {
  const row = await one(
    `SELECT u.id, u.email, u.name, u.created_at, p.weekly_budget_pence, p.shopping_trips_per_week, p.meals_per_day,
            p.preferred_chain, p.cook_once_eat_twice, h.data_enc, h.consent_at
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     LEFT JOIN health_profiles h ON h.user_id = u.id
     WHERE u.id = $1`,
    [userId],
  );
  if (!row) return null;
  const health = row.data_enc ? decryptJson(row.data_enc) : { diet: 'none', allergies: [] };
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at,
    weeklyBudgetPence: row.weekly_budget_pence ?? 4000,
    shoppingTripsPerWeek: row.shopping_trips_per_week ?? 1,
    mealsPerDay: row.meals_per_day ?? 2,
    preferredChain: row.preferred_chain ?? null,
    cookOnceEatTwice: row.cook_once_eat_twice ?? true,
    diet: health.diet ?? 'none',
    allergies: health.allergies ?? [],
    healthConsent: Boolean(row.consent_at),
    healthConsentAt: row.consent_at ?? null,
  };
}

export async function saveHealth(userId, { diet, allergies, consent }) {
  if (!consent) {
    // No consent: we keep no health data at all.
    await query('DELETE FROM health_profiles WHERE user_id = $1', [userId]);
    return;
  }
  const enc = encryptJson({ diet, allergies });
  await query(
    `INSERT INTO health_profiles (user_id, data_enc, consent_at) VALUES ($1, $2, now())
     ON CONFLICT (user_id) DO UPDATE SET data_enc = EXCLUDED.data_enc, updated_at = now()`,
    [userId, enc],
  );
}
