import { many } from '../db/index.js';
import { isoDate } from '../lib/dates.js';

export function rowToItem(r) {
  return {
    id: r.id,
    name: r.name,
    quantity: Number(r.quantity),
    unit: r.unit,
    category: r.category,
    expiryDate: isoDate(r.expiry_date),
    addedAt: r.added_at,
    pricePence: r.price_pence ?? null,
    source: r.source ?? null,
    shared: Boolean(r.shared),
  };
}

export async function listInventory(userId) {
  const rows = await many('SELECT * FROM inventory_items WHERE user_id = $1 ORDER BY expiry_date ASC NULLS LAST, name ASC', [userId]);
  return rows.map(rowToItem);
}
