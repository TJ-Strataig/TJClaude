// Laad de Worker zoals de bundelaar dat doet, zonder bestanden te genereren.
import { registerHooks } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';

const src = new URL('../src/', import.meta.url).href;
registerHooks({
  resolve(name, context, next) {
    if (context.parentURL?.startsWith(src) && name.startsWith('./') && !name.endsWith('.ts')) name += '.ts';
    return next(name, context);
  },
  load(url, context, next) {
    if (!url.startsWith(src) || !url.endsWith('.ts')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});

// Lokale D1-vervanger met de echte migraties en transactionele batch.
export function database() {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL(file, dir), 'utf8'));
  }
  return {
    raw: db,
    prepare(sql) {
      const stmt = db.prepare(sql);
      let values = [];
      return {
        bind(...args) {
          values = sql.includes('?1') ? [Object.fromEntries(args.map((v, i) => [i + 1, v]))] : args;
          return this;
        },
        first: () => stmt.get(...values) ?? null,
        all: () => ({ results: stmt.all(...values) }),
        run: () => ({ meta: stmt.run(...values) }),
      };
    },
    batch(stmts) {
      db.exec('BEGIN');
      try {
        const results = stmts.map(stmt => stmt.all());
        db.exec('COMMIT');
        return results;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

// groupLinks gebruikt MAX_MEMBERS bij het laden en spaces verwijst terug naar groupLinks.
await import('../src/groupLinks.ts');
