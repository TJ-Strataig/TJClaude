import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from './worker.mjs';
const { upsertNote, deleteNote } = await import('../src/wines.ts');

function setup() {
  const DB = database();
  DB.raw.exec(`INSERT INTO users (id,name) VALUES ('a','A'),('b','B');
    INSERT INTO spaces (id,name,kind,owner_id,created_at) VALUES ('g','Groep','group','a',0);
    INSERT INTO space_members (space_id,user_id,created_at) VALUES ('g','a',0),('g','b',0);
    INSERT INTO wines (id,created_by,created_at,updated_at,space_id) VALUES ('w','a',1,1,'g');
    INSERT INTO notes (id,user_id,wine_id,created_at,updated_at,rating,co_tasters) VALUES ('n','a','w',1,1,3,'["b"]');`);
  return { DB };
}
const author = { id: 'a' }, member = { id: 'b' };
const conflict = { status: 409 };

test('oude invoer kan een gezamenlijke notitie niet overschrijven of wissen', async () => {
  const env = setup();
  const stale = { version: 'n:1', rating: 5, text: 'oud' };
  const saved = await upsertNote(env, member, 'w', { version: 'n:1', text: 'nieuw' });
  await assert.rejects(upsertNote(env, author, 'w', stale), conflict);
  await assert.rejects(deleteNote(env, author, 'w', stale), conflict);
  await assert.rejects(upsertNote(env, author, 'w', { rating: 2 }), conflict);
  const version = 'n:' + saved.notes[0].updated_at;
  const fresh = await upsertNote(env, author, 'w', { version, rating: 5 });
  assert.equal(fresh.notes[0].text, 'nieuw');
  assert.equal(fresh.notes[0].rating, 5);
  await deleteNote(env, member, 'w', { version: 'n:' + fresh.notes[0].updated_at });
  await assert.rejects(upsertNote(env, member, 'w', stale), conflict);
  env.DB.raw.close();
});

test('na verwijderen maakt een oud formulier de notitie niet opnieuw aan', async () => {
  const env = setup();
  await deleteNote(env, author, 'w', { version: 'n:1' });
  await assert.rejects(upsertNote(env, author, 'w', { version: 'n:1', text: 'oud' }), conflict);
  const result = await upsertNote(env, author, 'w', { version: null, method: 'sden', text: 'vers', is_private: true });
  assert.equal(result.notes.length, 1);
  assert.equal(result.is_private, 1);
  await assert.rejects(upsertNote(env, author, 'w', { version: null, text: 'dubbel' }), conflict);
  env.DB.raw.close();
});

test('twee gelijktijdige updates van dezelfde versie hebben één winnaar', async () => {
  const env = setup();
  const results = await Promise.allSettled([author, member].map(user =>
    upsertNote(env, user, 'w', { version: 'n:1', text: user.id })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.status, 409);
  env.DB.raw.close();
});
