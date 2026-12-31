import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { study } from '../src/core.mjs';
import { parts, readState, tagGuid } from '../src/exchange.mjs';
import { revitModel } from '../src/revit.mjs';
import { review, east } from '../src/search.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
function bounds(o) {
  if (o.boxes) return o.boxes[0];
  if (o.cylinder) {
    const [x, y, z, x1, , , r] = o.cylinder;
    return [x, y - r, z - r, x1, y + r, z + r];
  }
  const xyz = [0, 1, 2].map((i) => o.mesh.v.map((v) => v[i]));
  return [...xyz.map((v) => Math.min(...v)), ...xyz.map((v) => Math.max(...v))];
}
test('Revit bay shares the same ids and per-piece bounds as all six supplied IFCs', () => {
  for (const bay of ['West', 'East'])
    for (const revision of ['before', 'shared', 'least-cost']) {
      const name = bay + '-' + revision;
      const { p, s } = readState(JSON.parse(read('studies/' + name + '.json')));
      const text = read('models/' + name + '.ifc');
      const r = revitModel(p, s);
      assert.equal(r.schema, 'BayLab.Revit/1');
      assert.equal(r.units, 'mm');
      const list = parts(s.model);
      assert.equal(list.length, r.items.length);
      assert.equal(new Set(r.items.map((v) => v.guid)).size, r.items.length);
      list.forEach(({ tag, min, max }, j) => {
        const o = r.items[j];
        assert.equal(o.tag, tag);
        assert.equal(o.guid, tagGuid(tag, bay.toLowerCase()));
        assert.ok(text.includes(o.guid));
        assert.deepEqual(bounds(o), [...min, ...max]);
      });
    }
});
test('Dropped rectangular duct keeps its width in Y and its depth in X', () => {
  const { p, s } = readState(JSON.parse(read('studies/West-least-cost.json')));
  const a = revitModel(p, s).items.filter((o) => o.widthAlongY);
  assert.deepEqual(
    a.map((o) => o.tag),
    ['SD-04-02', 'SD-04-04'],
  );
  for (const o of a) {
    const b = bounds(o);
    assert.equal(b[3] - b[0], p.ductH);
    assert.equal(b[4] - b[1], p.ductW);
    assert.equal(Math.abs(o.axis[5] - o.axis[2]), 320);
  }
});
test('Straight fire main remains a circle and all offsets retain their mitred faces', () => {
  const straight = revitModel(review, study(review, 0));
  assert.deepEqual(straight.items.at(-1).cylinder, [0, 1730, 2860, 12000, 1730, 2860, 80]);
  for (const p of [review, east])
    for (const pair of [
      [520, 360],
      [-320, 0],
      [0, -160],
      [500, 160],
      [-300, -160],
    ]) {
      const r = revitModel(p, study(p, 3, pair));
      for (const o of r.items.filter((q) => q.mesh)) {
        const { v, f } = o.mesh;
        const edges = new Set();
        for (const loop of f) {
          assert.ok(loop.length >= 3);
          assert.equal(loop.length, new Set(loop).size);
          loop.forEach((from, i) => {
            const to = loop[(i + 1) % loop.length];
            assert.ok(v[from] && v[to] && from !== to);
            assert.ok(!edges.has(from + ',' + to));
            edges.add(from + ',' + to);
          });
        }
        for (const edge of edges) assert.ok(edges.has(edge.split(',').reverse().join(',')));
      }
    }
});
test('Revit export reflects the active trial including failing geometry, without changing study inputs', () => {
  const p = { ...review, width: 3650, length: 13500, slab: 3900, ductW: 550, pipeD: 180 };
  const s = study(p, 3, [620, -250]);
  const snapshot = JSON.stringify(s);
  const r = JSON.parse(JSON.stringify(revitModel(p, s)));
  assert.deepEqual(r.items[3].boxes[0], [0, 0, -160, 13500, 3650, 0]);
  assert.equal(r.items[4].level, 4060);
  for (const axis of r.items.filter((o) => o.axis).map((o) => o.axis)) {
    assert.ok(axis.every(Number.isFinite));
    assert.ok(Math.hypot(...axis.slice(0, 3).map((x, i) => x - axis[i + 3])) > 0);
  }
  assert.equal(r.items.find((o) => o.tag === 'SD-04-03').axis[1], 3650 / 2 - 250 - 620);
  assert.equal(r.items.find((o) => o.tag === 'FW-04-03').axis[2], p.pipeZ - 250);
  assert.equal(JSON.stringify(s), snapshot);
  assert.equal(revitModel(p, study(p, 0)).items.length, 7);
});
