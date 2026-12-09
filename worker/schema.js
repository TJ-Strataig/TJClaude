// Creates the D1 tables on first use, so a deploy needs no separate migration step.
// The statements are idempotent (CREATE ... IF NOT EXISTS) and run once per isolate.
import initSql from '../migrations/0001_init.sql';

const statements = initSql
  .replace(/--[^\n]*/g, '')
  .split(';')
  .map(s => s.trim())
  .filter(Boolean);

let ready = null;
export function ensureSchema(env) {
  if (!ready) {
    ready = env.DB.batch(statements.map(s => env.DB.prepare(s))).catch(e => { ready = null; throw e; });
  }
  return ready;
}
