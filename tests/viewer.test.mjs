import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkModelSet, costLines } from '../src/qto.mjs';

// This fixture reader only understands the single-line records written by the
// examples. It uses each file's own containment relations, not the bill of costs.
function fixture(name) {
  const file = readFileSync(new URL('../models/' + name + '.ifc', import.meta.url), 'utf8');
  const roots = new Map();
  for (const [, ref, id] of file.matchAll(/^(#\d+)=IFC[A-Z]+\('([0-3][\w$]{21})'/gm))
    roots.set(ref, id);
  const items = [];
  for (const [, refs] of file.matchAll(/=IFCRELCONTAINEDINSPATIALSTRUCTURE\(.*?,\((#[#,\d]+)\),#/g)) {
    for (const ref of refs.split(',')) {
      assert.ok(roots.has(ref), name + ' has an unrecognised element ' + ref);
      items.push({ guid: roots.get(ref) });
    }
  }
  return { items, meta: file.includes("IFCPROPERTYSINGLEVALUE('BayLabStudy'") };
}

test('the two discipline IFCs combine, but adding their Level 04 extract would bill 368 items twice', () => {
  const civil = fixture('Faculty-Civil');
  const services = fixture('Faculty-Services');
  const floor = fixture('Level04-Combined');
  assert.deepEqual(
    [civil, services, floor].map((m) => m.items.length),
    [2281, 734, 368],
  );
  assert.doesNotThrow(() => checkModelSet([civil, services]));
  assert.throws(() => checkModelSet([civil, services, floor]), /368 repeated element IDs/);
  assert.throws(() => checkModelSet([civil, fixture('Site-Logistics')]), /865 repeated element IDs/);
  assert.throws(() => checkModelSet([floor, floor, floor]), /368 repeated element IDs/);
});

test('local corridor alternatives cannot create spurious cross-bay or cross-revision overlaps', () => {
  const west = fixture('West-before');
  assert.doesNotThrow(() => checkModelSet([west]));
  assert.throws(() => checkModelSet([west, fixture('West-shared')]), /7 repeated element IDs/);
  assert.throws(() => checkModelSet([west, fixture('East-before')]), /local coordinates/);
  assert.throws(() => checkModelSet([west, fixture('Level04-Combined')]), /local coordinates/);
});

test('the bill rejects ambiguous properties, repeated quantity sets and empty tags', () => {
  const rates = { A: ['Sample wall', 'm2', 20] };
  const quantity = { name: 'BayLab_Takeoff', rows: [['Area', 10]] };
  const study = {
    name: 'BayLab_Study',
    rows: [
      ['PracticeModel', true],
      ['Tag', 'W1'],
      ['RateID', 'A'],
    ],
  };
  const bill = (tag, ...data) => costLines({ tag, data }, rates);
  assert.equal(bill('W1', study, quantity)[0].cost, 200);
  assert.deepEqual(bill('W1', study, study, quantity), []);
  assert.deepEqual(bill('W1', study, quantity, quantity), []);
  assert.deepEqual(bill('W1', { ...study, rows: [['RateID', 'B'], ...study.rows] }, quantity), []);
  assert.deepEqual(
    bill('', { ...study, rows: [study.rows[0], ['Tag', ''], study.rows[2]] }, quantity),
    [],
  );
});
