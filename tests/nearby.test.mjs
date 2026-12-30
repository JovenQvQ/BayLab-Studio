import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { study } from '../src/core.mjs';
import { review, east, explore } from '../src/search.mjs';
import { nearby, contextCsv, sourceBay, screenRoutes } from '../src/nearby.mjs';
const read = (name) => readFileSync(new URL('../quantities/' + name, import.meta.url), 'utf8');
const mains = JSON.parse(read('Parallel-services.json'));
test('the wider check uses the two actual bay profiles and stable IFC coordinates', () => {
  assert.deepEqual(
    mains.map(({ tag, y, z, radius }) => [tag, y, z, radius]),
    [
      ['04-CW-M', 280, 2820, 30],
      ['04-SP-M', 2500, 2850, 45],
      ['04-CT-M', 2780, 2900, 0],
    ],
  );
  assert.equal(sourceBay({ ...review, under: 20 }), 'West');
  assert.equal(sourceBay({ ...east, shift: 800 }), 'East');
  for (const change of [{ width: 3100 }, { pipeZ: 2800 }, { depth: 830 }, { length: 13000 }])
    assert.equal(sourceBay({ ...review, ...change }), null);
  for (const p of [review, east]) {
    const r = study(p, 3, [520, 360]);
    const report = nearby(p, r, mains);
    assert.equal(report.smallest, 170);
    assert.equal(report.status, 'All 6 clear');
    const out = contextCsv(p, r, report);
    assert.equal(out.trim().split('\n').length, 7);
    for (const m of mains) assert.ok(out.includes(m.guid));
  }
});
test('two-service success can hide an overlap, a short gap or a conflict along a turn', () => {
  const trial = study(review, 3, [800, 800]);
  assert.ok(trial.fit);
  const result = nearby(review, trial, mains);
  assert.deepEqual(
    result.checks.filter((x) => x.gap < 0).map((x) => [x.run, x.main.tag]),
    [
      ['SD-04', '04-CW-M'],
      ['FW-04', '04-SP-M'],
    ],
  );
  assert.equal(result.checks[5].gap, 70);
  const small = nearby(review, study(review, 2), mains);
  assert.equal(small.short, 1);
  assert.ok(Math.abs(small.smallest - (Math.hypot(150, 10) - 125)) < 1e-6);
  const turn = nearby(review, study(review, 3, [620, 1100]), mains);
  assert.equal(turn.checks[3].finding, 'Overlap');
  assert.ok(Math.hypot(1730 + 1100 - 2500, 10) > 125 + 70);
});

// Independent projected Y/Z distances for every passing pair. Outward
// shifts cannot change Z. Dropping cannot narrow the limiting lateral
// distance here. Check the full turns and the fixed rectangular tray.
test('every exported local fit reconciles to the additional service checks', () => {
  for (const [p, name, expected] of [
    [review, 'West', [676, 504, 3440]],
    [east, 'East', [286, 308, 2724]],
  ]) {
    const rows = read(name + '-feasible.csv')
      .trim()
      .split('\n')
      .slice(1);
    const tallies = [0, 0, 0];
    const scan = explore(p);
    assert.equal(scan.candidates.length, rows.length);
    for (const [i, row] of rows.entries()) {
      const [d, f, headroom, gap, cost] = row.split(',').map(Number);
      const candidate = scan.candidates[i];
      assert.deepEqual(
        [d, f, headroom, gap, cost],
        [candidate.d, candidate.f, candidate.headroom, +candidate.gap.toFixed(5), candidate.cost],
      );
      const r = nearby(p, study(p, 3, [d, f]), mains);
      const water = 690 - Math.max(0, d);
      const sprinkler = Math.hypot(Math.max(0, 770 - Math.max(f, 0)), f < 0 ? 0 : 10) - 125;
      const tray = 870 - Math.max(f, 0);
      const min = Math.min(water, sprinkler, tray);
      assert.equal(r.hits > 0, min < 0);
      if (min >= 0) assert.ok(Math.abs(min - r.smallest) < 1e-7);
      tallies[r.hits ? 2 : r.short ? 1 : 0]++;
    }
    assert.deepEqual(tallies, expected);
    const screen = screenRoutes(p, scan, mains);
    assert.deepEqual([screen.pass, screen.short, screen.overlap], tallies);
  }
});
