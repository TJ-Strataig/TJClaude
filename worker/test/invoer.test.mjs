import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from './worker.mjs';
const { createWine, entryUsage, upsertNote } = await import('../src/wines.ts');

test('foto- en schrijffout kosten geen invoerplaats, ook bij opnieuw proberen', async () => {
  const DB = database();
  DB.raw.exec(`INSERT INTO users (id,name) VALUES ('a','A');
    INSERT INTO spaces (id,name,kind,owner_id,created_at) VALUES ('g','Groep','group','a',0);
    INSERT INTO space_members (space_id,user_id,created_at) VALUES ('g','a',0);`);
  const user = { id: 'a', legacy: false };
  const env = { DB, PHOTOS: { put() { throw Error('Opslag mislukt'); } } };
  const form = new FormData();
  form.set('data', JSON.stringify({ space_id: 'g', wine: { name: 'Test' } }));
  form.set('photo', new Blob([Uint8Array.of(255,216,255,1)]), 'test.jpg');
  const save = () => createWine(env, user, new Request('https://localhost', { method: 'POST', body: form }));
  async function check(n) {
    const { today, week } = await entryUsage(env, user);
    assert.deepEqual([today, week], [n, n]);
  }
  await assert.rejects(save(), /Opslag mislukt/);
  await check(0);
  form.delete('photo');
  const wine = await save();
  await check(1);
  DB.raw.exec("CREATE TRIGGER fout BEFORE INSERT ON notes BEGIN SELECT RAISE(FAIL, 'Schrijffout'); END");
  const add = () => upsertNote(env, user, wine.id, { version: null, text: 'test' });
  await assert.rejects(add(), /Schrijffout/);
  await check(1);
  DB.raw.exec('DROP TRIGGER fout');
  await add();
  await check(2);
  DB.raw.close();
});
