// Shared households (D1A "shared households" measure: duplicate purchases per household).
// Flatmates join with a short code. Each person keeps their own plan and budget; what's shared
// is pantry items they mark as shared, and a heads-up when a flatmate already bought something.
import crypto from 'node:crypto';
import { many, one, query } from '../db/index.js';
import { HttpError } from '../lib/http.js';
import { weekStart } from '../lib/dates.js';
import { rowToItem } from './inventory.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I

function newCode() {
  const bytes = crypto.randomBytes(6);
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}

export async function getHousehold(userId) {
  const row = await one(
    `SELECT h.id, h.name, h.code FROM household_members m JOIN households h ON h.id = m.household_id WHERE m.user_id = $1`,
    [userId],
  );
  if (!row) return null;
  const members = await many(
    `SELECT u.id, u.name FROM household_members m JOIN users u ON u.id = m.user_id WHERE m.household_id = $1 ORDER BY m.joined_at`,
    [row.id],
  );
  return { id: row.id, name: row.name, code: row.code, members: members.map((m) => ({ id: m.id, name: m.name, you: m.id === userId })) };
}

export async function createHousehold(userId, name) {
  if (await getHousehold(userId)) throw new HttpError(409, 'You are already in a household. Leave it first.');
  let created = null;
  for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
    created = await one('INSERT INTO households (name, code) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING RETURNING id', [name, newCode()]);
  }
  await query('INSERT INTO household_members (user_id, household_id) VALUES ($1, $2)', [userId, created.id]);
  return getHousehold(userId);
}

export async function joinHousehold(userId, code) {
  const h = await one('SELECT id FROM households WHERE code = $1', [String(code).trim().toUpperCase()]);
  if (!h) throw new HttpError(404, 'No household has that code. Check it with your flatmate.');
  const count = await one('SELECT count(*)::int AS n FROM household_members WHERE household_id = $1', [h.id]);
  if (count.n >= 8) throw new HttpError(409, 'That household is full (8 people).');
  await query(
    `INSERT INTO household_members (user_id, household_id) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET household_id = $2, joined_at = now()`,
    [userId, h.id],
  );
  return getHousehold(userId);
}

export async function leaveHousehold(userId) {
  const h = await getHousehold(userId);
  await query('DELETE FROM household_members WHERE user_id = $1', [userId]);
  if (h && h.members.length <= 1) await query('DELETE FROM households WHERE id = $1', [h.id]);
}

async function flatmateIds(userId) {
  const rows = await many(
    `SELECT m2.user_id FROM household_members m1 JOIN household_members m2 ON m2.household_id = m1.household_id
     WHERE m1.user_id = $1 AND m2.user_id <> $1`,
    [userId],
  );
  return rows.map((r) => r.user_id);
}

// Items flatmates marked as shared, labelled with whose they are.
export async function sharedPantry(userId) {
  const ids = await flatmateIds(userId);
  if (!ids.length) return [];
  const rows = await many(
    `SELECT i.*, u.name AS owner_name FROM inventory_items i JOIN users u ON u.id = i.user_id
     WHERE i.user_id = ANY($1::uuid[]) AND i.shared = true`,
    [ids],
  );
  return rows.map((r) => ({ ...rowToItem(r), owner: r.owner_name }));
}

// This week's purchases by flatmates: item key -> flatmate's name.
export async function flatmatePurchases(userId) {
  const ids = await flatmateIds(userId);
  if (!ids.length) return new Map();
  const rows = await many(
    `SELECT p.item_key, u.name, p.bought_at FROM shopping_purchases p JOIN users u ON u.id = p.user_id
     WHERE p.user_id = ANY($1::uuid[]) AND p.week_start = $2`,
    [ids, weekStart()],
  );
  return new Map(rows.map((r) => [r.item_key, { name: r.name, at: r.bought_at }]));
}
