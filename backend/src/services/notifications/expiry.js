// Expiry logic (pure). Reads expiry dates from A's inventory model only (D7: alert 2 days ahead).
import { daysBetween } from '../../lib/dates.js';

export function expiryStatus(expiryDate, today) {
  if (!expiryDate) return { status: 'none', daysLeft: null };
  const daysLeft = daysBetween(today, expiryDate);
  if (daysLeft < 0) return { status: 'expired', daysLeft };
  if (daysLeft === 0) return { status: 'today', daysLeft };
  if (daysLeft <= 2) return { status: 'soon', daysLeft };
  if (daysLeft <= 7) return { status: 'week', daysLeft };
  return { status: 'fresh', daysLeft };
}

// Items that need an alert: expired, expiring today, or within `withinDays` (default 2).
export function getExpiringItems(inventory, today, withinDays = 2) {
  return inventory
    .filter((i) => i.expiryDate && Number(i.quantity) > 0)
    .map((i) => ({ ...i, ...expiryStatus(i.expiryDate, today) }))
    .filter((i) => i.daysLeft <= withinDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export function expiryMessage(items) {
  if (items.length === 0) return null;
  const names = items.slice(0, 3).map((i) => i.name);
  const more = items.length > 3 ? ` and ${items.length - 3} more` : '';
  const first = items[0];
  const when = first.daysLeft < 0 ? 'has gone past its date' : first.daysLeft === 0 ? 'expires today' : first.daysLeft === 1 ? 'expires tomorrow' : `expires in ${first.daysLeft} days`;
  if (items.length === 1) return { title: `${first.name} ${when}`, body: 'Use it in tonight\'s meal or freeze it.' };
  return { title: `${items.length} items to use up`, body: `${names.join(', ')}${more}. Plan them into your next meals.` };
}
