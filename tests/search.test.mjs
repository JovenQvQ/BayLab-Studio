import { test } from 'node:test';
import assert from 'node:assert/strict';
import { study, validate, offsets, build } from '../src/core.mjs';
import {
  domain,
  explore,
  stress,
  resultFor,
  review,
  east,
  scenarios,
  fixedCase,
  repeat,
} from '../src/search.mjs';

test('all seven case studies balance tested, first rejection and feasible counts', () => {
  const expected = [4620, 3318, 4326, 0, 5175, 7140, 2542];
  scenarios.forEach(({ p }, i) => {
    const r = explore(p);
    assert.equal(r.total, i === 6 ? 18871 : 21033);
    assert.equal(r.candidates.length, expected[i]);
    assert.equal(Object.values(r.rejected).reduce((s, v) => s + v) + r.candidates.length, r.total);
    for (const c of Object.values(r.picks)) {
      if (!c) {
        assert.equal(expected[i], 0);
        continue;
      }
      const s = resultFor(p, c);
      assert.equal(s.fit, true);
      assert.deepEqual([s.gap, s.headroom, s.cost], [c.gap, c.headroom, c.cost]);
    }
  });
});
test('audit the factorised search against every full geometry pair at west and east', () => {
  for (const p of [review, east]) {
    const expected = explore(p);
    const candidates = new Map(expected.candidates.map((c) => [c.d + ',' + c.f, c]));
    for (const d of domain(p, 0))
      for (const f of domain(p, 1)) {
        const s = study(p, 3, [d, f]),
          c = candidates.get(d + ',' + f);
        assert.equal(s.fit, Boolean(c), 'Feasibility at ' + [d, f]);
        if (s.fit) assert.deepEqual([s.cost, s.headroom, s.gap], [c.cost, c.headroom, c.gap]);
      }
  }
});
test('all targets and cost ties select a feasible, non-dominated point', () => {
  const cases = [
    {},
    { under: 10 },
    { under: 15 },
    { spool: 80 },
    { reserve: 60 },
    { pipeD: 120, ductW: 420 },
    { depth: 440 },
    { depth: 1000 },
    { width: 2600 },
    { target: 2680 },
    { target: 3000 },
    {
      ductW: 320,
      ductH: 240,
      pipeD: 180,
      ductZ: 2700,
      pipeZ: 2810,
      pipeRate: 1,
      ductRate: 1,
      ductBend: 0,
      pipeBend: 0,
    },
  ];
  for (const delta of cases) {
    const p = validate({ ...review, ...delta });
    const { frontier, candidates, picks } = explore(p);
    if (!candidates.length) {
      assert.equal(picks.cost, null);
      continue;
    }
    for (const c of candidates) {
      assert.ok(frontier.some((a) => a.cost <= c.cost && a.headroom >= c.headroom));
      assert.ok(c.gap <= picks.gap.gap);
      assert.ok(c.headroom <= picks.height.headroom);
      assert.ok(c.cost >= picks.cost.cost);
    }
    for (const c of frontier)
      assert.ok(
        !candidates.some(
          (a) =>
            (a.cost < c.cost && a.headroom >= c.headroom) ||
            (a.cost <= c.cost && a.headroom > c.headroom),
        ),
      );
  }
});
test('manual west-bay calculation and the two possible cost/headroom records', () => {
  const r = explore(review);
  assert.deepEqual(r.frontier, [
    { d: -320, f: 220, headroom: 2410, gap: 70, cost: 17763.68 },
    { d: 520, f: 220, headroom: 2730, gap: 70, cost: 18096.48 },
  ]);
  const best = resultFor(review, r.picks.cost);
  assert.deepEqual(best.control, ['SD-04']);
  assert.equal(best.straight, 20);
  assert.equal(best.area, 1.6 * 12.64);
  assert.equal(best.pipe, 12.44);
  assert.equal(best.cost, +(best.area * 520 + best.pipe * 380 + 4 * (480 + 150)).toFixed(2));
  assert.equal(study(review, 3, [-310, 220]).status, 'Reserve short');
  assert.equal(study(review, 3, [500, 220]).status, 'Bends tight');
  assert.equal(study({ ...review, under: 10 }, 3, [-320, 220]).fit, true);
  assert.equal(study({ ...review, under: 15 }, 3, [-320, 220]).fit, false);
  assert.equal(study(east, 3, [-320, 220]).clashes, 2);
});
test('one repeated layout buys a larger minimum gap than the cheapest shared layout', () => {
  const { separate, shared, robust } = fixedCase;
  assert.equal(separate.cost, 35936.16);
  assert.equal(shared.cost, 36344.96);
  assert.equal(robust.cost, 36405.76);
  assert.deepEqual([robust.d, robust.f, robust.gap], [520, 360, 110]);
  assert.deepEqual([robust.left.headroom, robust.right.headroom], [2730, 2620]);
  const res = repeat(review, scenarios[3].p);
  assert.equal(res.count, 0);
  assert.equal(res.shared, null);
});
test('unchanged legs, blocked trials and invalid options are handled explicitly', () => {
  assert.equal(explore(scenarios[4].p).picks.cost.cost, 14544);
  const unchanged = build(review, 3, [0, 220]);
  assert.deepEqual(
    unchanged.routes.map((r) => r.points.length),
    [2, 6],
  );
  assert.equal(study(review, 3, [0, 220]).clashes, 1);
  for (const pair of [
    [-900, 45],
    [1000, -130],
    [0, -980],
    [1, 0],
    [-300, 210, 0],
    ['0', 0],
    [],
    null,
  ]) {
    assert.throws(() => offsets(review, 3, pair));
  }
  const tests = stress(review, explore(review).picks.cost);
  assert.equal(tests[1].same.fit, false);
  assert.equal(tests[2].revised.d, 520);
});

test('a 15 percent rate change rounds an exact half up to a whole dollar', () => {
  const p = { ...review, ductRate: 650 };
  const base = explore(p).picks.cost;
  const revised = stress(p, base).find((row) => row.title.includes('15%'));
  assert.equal(revised.same.cost, resultFor({ ...p, ductRate: 748 }, base).cost);
});
