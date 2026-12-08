// Small read-through cache in the api_cache table, so external APIs are called once per key per TTL.
import { one, query } from '../db/index.js';

export const dbCache = {
  async get(key, maxAgeSeconds) {
    const row = await one('SELECT data, fetched_at FROM api_cache WHERE key = $1', [key]);
    if (!row) return null;
    const age = (Date.now() - new Date(row.fetched_at).getTime()) / 1000;
    return age <= maxAgeSeconds ? row.data : null;
  },
  async set(key, data) {
    await query(
      `INSERT INTO api_cache (key, data, fetched_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, fetched_at = now()`,
      [key, JSON.stringify(data)],
    );
  },
};

export async function cached(key, maxAgeSeconds, fn) {
  const hit = await dbCache.get(key, maxAgeSeconds);
  if (hit) return hit;
  const fresh = await fn();
  await dbCache.set(key, fresh);
  return fresh;
}
