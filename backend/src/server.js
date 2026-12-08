// Local server: the API plus a daily 07:00 expiry check with node-cron.
import 'dotenv/config';
import cron from 'node-cron';
import app from './app.js';
import { getDb } from './db/index.js';
import { runDailyCheck } from './domain/daily.js';

const port = Number(process.env.PORT || 4000);
const db = await getDb();
app.listen(port, () => console.log(`Scran API on http://localhost:${port} (database: ${db.engine}${db.persistent ? '' : ', in memory'})`));

cron.schedule('0 7 * * *', () => runDailyCheck().then((r) => console.log('Daily check', r)).catch(console.error), { timezone: 'Europe/London' });
