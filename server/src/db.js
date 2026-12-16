import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');
export const DB_PATH = process.env.KPRICE_DB || path.join(ROOT, 'data', 'kprice.db');

if (!existsSync(DB_PATH)) {
  console.error(`Database not found at ${DB_PATH}. Run the scraper first:  python scraper/scrape.py`);
  process.exit(1);
}

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
db.exec(readFileSync(path.join(ROOT, 'scraper', 'schema.sql'), 'utf8'));

const cache = new Map();
// prepared statements, cached by SQL text
export function q(sql) {
  let st = cache.get(sql);
  if (!st) {
    st = db.prepare(sql);
    cache.set(sql, st);
  }
  return st;
}

// same as normalize() in scraper/units.py
export function normalize(text = '') {
  return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
