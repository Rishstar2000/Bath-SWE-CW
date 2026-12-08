// Database access. One tiny interface, `query(sql, params) -> { rows }`, over two engines:
//   - PostgreSQL (DATABASE_URL set): production.
//   - PGlite, Postgres compiled to WASM: tests, local runs with no server, and demo deploys.
// Both speak the same SQL, so the schema and every query are shared.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { seedDemo } from './demo-data.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const schema = readFileSync(path.join(here, 'schema.sql'), 'utf8');

const DATE = 1082;
const NUMERIC = 1700;
const INT8 = 20;

let dbPromise = null;

async function openPostgres(url) {
  const pg = (await import('pg')).default;
  pg.types.setTypeParser(DATE, (v) => v);
  pg.types.setTypeParser(NUMERIC, (v) => parseFloat(v));
  pg.types.setTypeParser(INT8, (v) => parseInt(v, 10));
  const local = /localhost|127\.0\.0\.1/.test(url);
  const pool = new pg.Pool({
    connectionString: url,
    ssl: local ? false : { rejectUnauthorized: false },
    max: 5,
  });
  return {
    engine: 'postgres',
    persistent: true,
    query: (text, params) => pool.query(text, params),
    exec: (text) => pool.query(text),
    close: () => pool.end(),
  };
}

async function openPglite(dataDir) {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite(dataDir || undefined, {
    parsers: {
      [DATE]: (v) => v,
      [NUMERIC]: (v) => parseFloat(v),
      [INT8]: (v) => parseInt(v, 10),
    },
  });
  await db.waitReady;
  return {
    engine: 'pglite',
    // On serverless hosts the disk is temporary, so data only lives as long as the instance.
    persistent: Boolean(dataDir) && !process.env.VERCEL,
    query: (text, params) => db.query(text, params),
    exec: (text) => db.exec(text),
    close: () => db.close(),
  };
}

async function open() {
  const url = process.env.DATABASE_URL;
  const db = url ? await openPostgres(url) : await openPglite(process.env.PGLITE_DIR);
  await db.exec(schema);
  if (process.env.SEED_DEMO !== 'false') await seedDemo(db);
  return db;
}

export function getDb() {
  if (!dbPromise) {
    dbPromise = open().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export async function resetDbForTests() {
  if (dbPromise) {
    const db = await dbPromise;
    await db.close?.();
  }
  dbPromise = null;
}

export async function query(text, params) {
  const db = await getDb();
  return db.query(text, params);
}

export async function one(text, params) {
  const { rows } = await query(text, params);
  return rows[0] ?? null;
}

export async function many(text, params) {
  const { rows } = await query(text, params);
  return rows;
}
