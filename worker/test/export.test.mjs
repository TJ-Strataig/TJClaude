import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCsv } from '../../web/csv.js';
import { TASTING, METHOD_LABEL } from '../../web/tasting.js';

const labels = {
  TASTING, METHOD_LABEL, methodOf: n => n.method, namesText: () => 'Proever',
  fmtRating: String, userName: () => 'Lid', shareUrl: () => '', ACQ: {}, space: () => 'Groep',
};

test('mislukte, onvolledige en lege lijsten leveren geen CSV op', async () => {
  await assert.rejects(makeCsv(async () => { throw Error('offline'); }, labels), /offline/);
  for (const data of [null, [{}], []]) await assert.rejects(makeCsv(async () => data, labels));
});

test('verse CSV bevat wijnvelden, alle notities, WSET, en ook wijnen zonder notitie', async () => {
  const { csv, wines, notes } = await makeCsv(async () => [{
    name: '=proef', classification: 'DOCG', bottle_ml: 1500, drink_from: 2025, drink_until: 2030,
    description: 'Kruidig; "rood"', notes: [{ method: 'wset', nose_primary: ['kers'] }, { method: 'sden', text: 'Lekker' }],
  }, { name: 'Zonder notitie', notes: [] }], labels);
  assert.deepEqual([wines, notes], [2, 2]);
  assert.equal(csv.split('\r\n').length, 4);
  for (const value of ["'=proef", 'DOCG;1500;2025;2030', 'Kruidig; ""rood""', 'kers', 'Lekker', 'Zonder notitie']) {
    assert.ok(csv.includes(value), value);
  }
});
