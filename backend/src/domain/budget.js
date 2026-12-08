import { many, one, query } from '../db/index.js';
import { addDays, isoDate, today, weekStart } from '../lib/dates.js';

export function rowToSpend(r) {
  return { id: r.id, amountPence: r.amount_pence, description: r.description, chain: r.chain, date: isoDate(r.spent_on), createdAt: r.created_at };
}

export async function budgetSummary(userId, on = today()) {
  const start = weekStart(on);
  const end = addDays(start, 6);
  const profile = await one('SELECT weekly_budget_pence FROM profiles WHERE user_id = $1', [userId]);
  const limit = profile?.weekly_budget_pence ?? 4000;
  const entries = (await many('SELECT * FROM spending WHERE user_id = $1 AND spent_on BETWEEN $2 AND $3 ORDER BY spent_on DESC, created_at DESC', [userId, start, end])).map(rowToSpend);
  const spent = entries.reduce((s, e) => s + e.amountPence, 0);
  const historyStart = addDays(start, -7 * 7);
  const hist = await many(
    'SELECT spent_on, amount_pence FROM spending WHERE user_id = $1 AND spent_on BETWEEN $2 AND $3',
    [userId, historyStart, end],
  );
  const history = [];
  for (let i = 7; i >= 0; i -= 1) {
    const ws = addDays(start, -7 * i);
    const we = addDays(ws, 6);
    history.push({ weekStart: ws, spentPence: hist.filter((h) => isoDate(h.spent_on) >= ws && isoDate(h.spent_on) <= we).reduce((s, h) => s + h.amount_pence, 0) });
  }
  return {
    weekStart: start,
    weekEnd: end,
    weeklyLimitPence: limit,
    spentPence: spent,
    remainingPence: limit - spent,
    entries,
    history,
  };
}

// The one place that writes spending (dev plan rule). "Mark as bought" calls this too.
export async function addSpending(userId, { amountPence, description, chain = null, date = today() }) {
  const row = await one(
    'INSERT INTO spending (user_id, amount_pence, description, chain, spent_on) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [userId, amountPence, description, chain, date],
  );
  return rowToSpend(row);
}

export async function deleteSpending(userId, id) {
  const res = await query('DELETE FROM spending WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);
  return res.rows.length > 0;
}
