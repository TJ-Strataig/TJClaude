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

function photoFixture() {
  const DB = database();
  DB.raw.exec(`INSERT INTO users (id,name) VALUES ('a','A');
    INSERT INTO spaces (id,name,kind,owner_id,created_at) VALUES ('g','Groep','group','a',0);
    INSERT INTO space_members (space_id,user_id,created_at) VALUES ('g','a',0);`);
  const files = new Set();
  const env = { DB, PHOTOS: {
    put(key) { files.add(key); },
    delete(keys) { for (const key of keys) files.delete(key); },
  } };
  const form = new FormData();
  form.set('data', JSON.stringify({ space_id: 'g', wine: { name: 'Test' } }));
  for (const name of ['photo', 'thumb', 'back_photo']) {
    form.set(name, new Blob([Uint8Array.of(255,216,255,1)]), 'test.jpg');
  }
  const user = { id: 'a', legacy: false };
  const request = () => new Request('https://localhost', { method: 'POST', body: form });
  const create = () => createWine(env, user, request());
  const current = () => new Set(Object.values(DB.raw.prepare('SELECT photo_key,thumb_key,back_photo_key FROM wines').get()));
  return { DB, env, user, files, form, request, create, current };
}

test('nieuwe wijn bewaart uitsluitend de foto’s van een bevestigde invoer', async () => {
  const { DB, env, user, files, form, create, current } = photoFixture();
  const back = form.get('back_photo');
  form.set('back_photo', new Blob(['test']), 'test.jpg');
  await assert.rejects(create(), { status: 400 });
  assert.equal(files.size, 0);
  form.set('back_photo', back);
  const batch = DB.batch;
  DB.batch = () => { throw Error('Schrijffout'); };
  await assert.rejects(create(), /Schrijffout/);
  assert.equal(files.size, 0);
  assert.equal((await entryUsage(env, user)).today, 0);
  DB.batch = rows => { batch(rows); throw Error('Antwoord verloren'); };
  await assert.rejects(create(), /Antwoord verloren/);
  assert.equal((await entryUsage(env, user)).today, 1);
  assert.equal(files.size, 3);
  assert.deepEqual(files, current());
  DB.raw.close();
});

test('foto vervangen behoudt de opgeslagen versie bij fouten en gelijktijdige wijzigingen', async () => {
  const { replacePhoto } = await import('../src/wines.ts');
  const { DB, env, user, files, form, request, create, current } = photoFixture();
  const wine = await create();
  const initial = current();
  const replace = () => replacePhoto(env, user, wine.id, request());
  const back = form.get('back_photo');
  form.set('back_photo', new Blob(['test']), 'test.jpg');
  for (let i = 0; i < 3; i++) {
    await assert.rejects(replace(), { status: 400 });
    assert.deepEqual(files, initial);
  }
  form.set('back_photo', back);
  DB.raw.exec("CREATE TRIGGER fout BEFORE UPDATE ON wines BEGIN SELECT RAISE(FAIL, 'Schrijffout'); END");
  await assert.rejects(replace(), /Schrijffout/);
  assert.deepEqual(files, initial);
  DB.raw.exec('DROP TRIGGER fout');
  const results = await Promise.allSettled([replace(), replace()]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.status, 409);
  assert.deepEqual(files, current());
  assert.equal(files.size, 3);
  assert.notDeepEqual(files, initial);
  DB.raw.close();
});

test('tijdelijk uitgestelde verwijdering wordt door de nachtelijke taak voltooid', async () => {
  const { replacePhoto } = await import('../src/wines.ts');
  const { purgeRemovedPhotos } = await import('../src/cellar.ts');
  const { DB, env, user, files, request, create, current } = photoFixture();
  const wine = await create();
  const remove = env.PHOTOS.delete;
  env.PHOTOS.delete = () => { throw Error('Tijdelijk offline'); };
  await replacePhoto(env, user, wine.id, request());
  assert.equal(files.size, 6);
  env.PHOTOS.delete = remove;
  await purgeRemovedPhotos(env);
  assert.deepEqual(files, current());
  DB.raw.close();
});
