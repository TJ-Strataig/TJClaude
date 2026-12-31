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
