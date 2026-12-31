import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from './worker.mjs';
const { cellarSnapshot } = await import('../src/cellar.ts');

test('volgnummers lopen ook op bij dezelfde milliseconde, een lege lijst en een andere gebruiker', async () => {
  const DB = database();
  DB.raw.exec(`INSERT INTO users (id,name) VALUES ('a','A'),('b','B');
    INSERT INTO wines (id,created_by,created_at,updated_at,cellar_wine_id) VALUES ('w','a',1,1,'kelder');
    INSERT INTO notes (id,user_id,wine_id,created_at,updated_at,rating) VALUES ('n','a','w',1,1,4.5);`);
  const first = await cellarSnapshot({ DB }, 'a');
  assert.equal(first.tastings[0].rating, 4.5);
  assert.deepEqual(await cellarSnapshot({ DB }, 'b'), { revision: first.revision + 1, tastings: [] });
  DB.raw.exec('UPDATE notes SET is_private = 1');
  assert.deepEqual(await cellarSnapshot({ DB }, 'a'), { revision: first.revision + 2, tastings: [] });
  DB.raw.exec('DELETE FROM cellar_sync_counter');
  await assert.rejects(cellarSnapshot({ DB }, 'a'), /Volgnummer/);
  DB.raw.close();
});

test('kleine lijsten blijven JSON, grote lijsten krijgen volledige genummerde delen', async () => {
  const { snapshotRequest } = await import('../src/cellar.ts');
  assert.equal(JSON.parse(snapshotRequest(1, []).body).confirm_empty, true);
  const notes = Array.from({ length: 2001 }, (_, id) => ({ id: String(id), text: 'Rôti' }));
  const req = snapshotRequest(5, notes);
  assert.equal(req.headers['content-type'], 'application/x-ndjson');
  const [header, ...parts] = (await new Response(req.body).text()).trimEnd().split('\n').map(JSON.parse);
  assert.deepEqual(header, { revision: 5, count: 2001 });
  assert.equal(parts.length, 21);
  parts.forEach((p, i) => assert.equal(p.offset, i * 100));
  assert.deepEqual(parts.flatMap(p => p.notes), notes);
  assert.throws(() => snapshotRequest(6, notes.concat(notes)));
});
