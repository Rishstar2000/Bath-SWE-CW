import { describe, expect, it } from 'vitest';
import { expiryMessage, expiryStatus, getExpiringItems } from '../src/services/notifications/expiry.js';

const today = '2026-12-08';
const inv = [
  { id: 1, name: 'Milk', quantity: 1, expiryDate: '2026-12-08' },
  { id: 2, name: 'Spinach', quantity: 1, expiryDate: '2026-12-09' },
  { id: 3, name: 'Chicken', quantity: 1, expiryDate: '2026-12-06' },
  { id: 4, name: 'Rice', quantity: 1, expiryDate: null },
  { id: 5, name: 'Yogurt', quantity: 1, expiryDate: '2026-12-10' },
  { id: 6, name: 'Cheese', quantity: 1, expiryDate: '2026-12-11' },
];

describe('expiry check (D7: alert 2 days ahead)', () => {
  it('includes an item that expires today', () => {
    expect(getExpiringItems(inv, today).find((i) => i.name === 'Milk')).toMatchObject({ status: 'today', daysLeft: 0 });
  });
  it('includes an item that expires tomorrow', () => {
    expect(getExpiringItems(inv, today).find((i) => i.name === 'Spinach')).toMatchObject({ status: 'soon', daysLeft: 1 });
  });
  it('includes an item that has already expired, first', () => {
    const list = getExpiringItems(inv, today);
    expect(list[0]).toMatchObject({ name: 'Chicken', status: 'expired', daysLeft: -2 });
  });
  it('ignores an item with no expiry date', () => {
    expect(getExpiringItems(inv, today).some((i) => i.name === 'Rice')).toBe(false);
    expect(expiryStatus(null, today).status).toBe('none');
  });
  it('alerts exactly 2 days ahead but not 3', () => {
    const names = getExpiringItems(inv, today).map((i) => i.name);
    expect(names).toContain('Yogurt');
    expect(names).not.toContain('Cheese');
  });
  it('writes one message for several items', () => {
    const msg = expiryMessage(getExpiringItems(inv, today));
    expect(msg.title).toBe('4 items to use up');
  });
});
