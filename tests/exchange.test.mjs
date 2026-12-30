import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaults, study } from '../src/core.mjs';
import { review, east, explore, fixedCase } from '../src/search.mjs';
import {
  csv,
  parts,
  tagGuid,
  restoreFromModel,
  saveState,
  readState,
  exportModel,
} from '../src/exchange.mjs';
const file = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const types = { duct: 'IFCDUCTSEGMENT', pipe: 'IFCPIPESEGMENT', beam: 'IFCBEAM', slab: 'IFCSLAB' };

test('read a v1 study with implicit allowances, and reject malformed inputs or metadata', () => {
  const { reserve, spool, under, ...inputs } = defaults;
  const loaded = readState({ version: 1, route: 1, inputs });
  assert.deepEqual(loaded.p, defaults);
  for (const v of [
    null,
    {},
    { version: 9 },
    { version: 1, route: 3, inputs },
    { version: 2, route: 3, inputs: review, offsets: [11, 31] },
  ])
    assert.throws(() => readState(v));
});
test('all six corridor examples round-trip their exact input geometry and stable IFC identifiers', () => {
  const guids = new Map();
  for (const [name, p] of [
    ['West', review],
    ['East', east],
  ]) {
    for (const phase of ['before', 'least-cost', 'shared']) {
      const id = name + '-' + phase;
      const text = file('studies/' + id + '.json');
      const f = file('models/' + id + '.ifc');
      const json = JSON.parse(text),
        r = readState(json);
      assert.deepEqual(r.p, p);
      const chosen =
        phase === 'before'
          ? { d: 0, f: 0 }
          : phase === 'shared'
            ? fixedCase.robust
            : explore(p).picks.cost;
      assert.deepEqual(r.s.spec, [chosen.d, chosen.f]);
      assert.deepEqual(saveState(r.p, r.s), json);
      const items = parts(r.s.model).map((o) => ({ ...o, type: types[o.kind] }));
      const live = exportModel(r.p, r.s);
      assert.equal(items.length, phase === 'before' ? 7 : 15);
      for (const o of items) {
        const guid = tagGuid(o.tag, name.toLowerCase());
        assert.match(guid, /^[0-3][0-9A-Za-z_$]{21}$/);
        assert.ok(f.includes(guid) && live.includes(guid));
        const key = name + '-' + o.tag;
        if (guids.has(guid)) assert.equal(guids.get(guid), key);
        guids.set(guid, key);
      }
      assert.deepEqual(restoreFromModel(text, items.reverse()).s.spec, r.s.spec);
    }
  }
  assert.equal(guids.size, 30);
});
test('a recoverable study needs every tag, class and model extent to agree', () => {
  const s = study(review, 3, [-320, 220]);
  const text = JSON.stringify(saveState(review, s));
  const list = parts(s.model).map((o) => ({ ...o, type: types[o.kind] }));
  assert.equal(restoreFromModel(' '.repeat(16385), list), null);
  assert.throws(() => restoreFromModel(text, list.slice(1)), /count/);
  assert.throws(() => restoreFromModel(text, [list[1], ...list.slice(1)]), /tags/);
  assert.throws(
    () => restoreFromModel(text, [{ ...list[0], type: 'IFCWALL' }, ...list.slice(1)]),
    /match/,
  );
  list[0].min[1] += 2;
  assert.throws(() => restoreFromModel(text, list), /Extent/);
});
test('numbers remain numeric and spreadsheet formula prefixes are escaped in imported strings', () => {
  const t = csv([
    ['Name', 'Value'],
    ['  =token', -320],
    ['@tag', 0],
    ['He said "yes"', 9],
    ['+item', 2],
    ['-tag', 1],
  ]);
  assert.equal(t.charCodeAt(0), 0xfeff);
  assert.ok(t.includes('"\u0027  =token",-320'));
  assert.ok(t.includes('"He said ""yes""",9'));
  for (const name of ['@tag', '+item', '-tag']) assert.ok(t.includes('"\u0027' + name + '"'));
});

test('an unselected Independent route survives both JSON and IFC metadata round trips', () => {
  const independent = [520, 360];
  for (const id of [0, 1, 2, 3]) {
    const s = study(review, id, independent);
    const json = saveState(review, s, independent);
    const text = JSON.stringify(json);
    const items = parts(s.model).map((o) => ({ ...o, type: types[o.kind] }));
    const chosen = restoreFromModel(text, items);
    assert.deepEqual(chosen.s.spec, s.spec);
    assert.equal(chosen.s.idx, id);
    assert.deepEqual(chosen.independent, independent);
    assert.deepEqual(readState(json).independent, independent);
    assert.ok(exportModel(review, s, 'west', independent).includes(text));
  }
  const old = saveState(review, study(review, 1));
  assert.equal(readState(old).independent, null);
  assert.throws(() => readState({ ...old, independent: [42, 25] }), /range/);
  assert.throws(() => readState({ ...old, offsets: [390, 390] }), /disagree/);
});
