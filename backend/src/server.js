// Local server: the API plus a daily 07:00 expiry check with node-cron.
import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import cron from 'node-cron';
import app from './app.js';
import { getDb } from './db/index.js';
import { runDailyCheck } from './domain/daily.js';

// SERVE_WEB=../public serves the built web app from the same origin, as Vercel does (used by CI's browser tests).
if (process.env.SERVE_WEB) {
  const dir = path.resolve(process.cwd(), process.env.SERVE_WEB);
  app.use(express.static(dir, { setHeaders: (res, file) => file.endsWith('sw.js') && res.set('Cache-Control', 'no-cache') }));
  app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/api') ? res.sendFile(path.join(dir, 'index.html')) : next()));
}

const port = Number(process.env.PORT || 4000);
const db = await getDb();
app.listen(port, () => console.log(`Scran API on http://localhost:${port} (database: ${db.engine}${db.persistent ? '' : ', in memory'})`));

cron.schedule('0 7 * * *', () => runDailyCheck().then((r) => console.log('Daily check', r)).catch(console.error), { timezone: 'Europe/London' });
