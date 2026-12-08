// Seeds the demo account into an empty database: node src/db/demo.js
import 'dotenv/config';
import { getDb } from './index.js';
const db = await getDb();
console.log(`Database ready (${db.engine}). Demo account is seeded when the database is empty.`);
await db.close();
