// sendNotification(user, message): stores an in-app notification and sends Web Push to the user's devices.
import * as webpush from 'web-push';
import { many, query } from '../../db/index.js';

let configured = false;
function configure() {
  if (configured) return Boolean(process.env.VAPID_PUBLIC_KEY);
  configured = true;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:scran@example.com', pub, priv);
  return true;
}

export function pushConfigured() {
  return configure();
}

export async function sendNotification(userId, { kind, title, body, dedupeKey = null, url = '/' }) {
  const inserted = await query(
    `INSERT INTO notifications (user_id, kind, title, body, dedupe_key) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, dedupe_key) DO NOTHING RETURNING id`,
    [userId, kind, title, body, dedupeKey],
  );
  if (inserted.rows.length === 0) return { created: false, pushed: 0 };
  if (!configure()) return { created: true, pushed: 0 };
  const subs = await many('SELECT endpoint, keys FROM push_subscriptions WHERE user_id = $1', [userId]);
  let pushed = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title, body, url }), { TTL: 86400 });
        pushed += 1;
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await query('DELETE FROM push_subscriptions WHERE endpoint = $1', [s.endpoint]);
        }
      }
    }),
  );
  return { created: true, pushed };
}
