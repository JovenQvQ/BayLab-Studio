// Run from the project root with node --test tests/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { all, build, defaults, fields, fitOffset, study, validate } from '../src/core.mjs';

const straight = 0,
  drop = 1,
  split = 2;
const inputs = (changes) => validate({ ...defaults, ...changes });
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `expected ${expected}, received ${actual}`);
}
function clearance(result, x, y) {
  const checks = result.ranges.filter((r) => r.x === x && r.y === y);
  assert.equal(checks.length, 1, `expected one check for ${x} against ${y}`);
  return checks[0];
}

test('sample bay has three beams, two slabs and invariant route endpoints', () => {
  const initial = build(defaults, straight);
  assert.deepEqual(
    initial.boxes.map(({ id, min, max }) => [id, min, max]),
    [
      ['B-01', [3600, 1200, 2780], [8400, 1800, 3600]],
      ['B-02', [3200, 0, 3140], [3600, 3000, 3600]],
      ['B-03', [8400, 0, 3140], [8800, 3000, 3600]],
      ['F-04', [0, 0, -160], [12000, 3000, 0]],
      ['F-05', [0, 0, 3600], [12000, 3000, 3760]],
    ],
  );
  assert.deepEqual(
    initial.routes.map((r) => r.points),
    [
      [
        [0, 1250, 2880],
        [12000, 1250, 2880],
      ],
      [
        [0, 1730, 2860],
        [12000, 1730, 2860],
      ],
    ],
  );
  for (const idx of [drop, split]) {
    const changed = build(defaults, idx);
    assert.deepEqual(changed.boxes, initial.boxes);
    changed.routes.forEach(({ points }, k) => {
      assert.equal(points.length, 6);
      assert.deepEqual([points[0], points.at(-1)], initial.routes[k].points);
      for (let j = 1; j < points.length; j++) {
        assert.equal(points[j].filter((v, a) => v !== points[j - 1][a]).length, 1);
      }
    });
  }
  assert.deepEqual(build(defaults, drop).routes[0].points[2], [2600, 1250, 2490]);
  assert.deepEqual(build(defaults, split).routes[0].points[2], [2600, 630, 2880]);
  assert.deepEqual(build(defaults, split).routes[1].points[2], [2600, 2350, 2860]);
});

test('sample headroom, controlling gaps, nominal takeoffs and prices match hand calculations', () => {
  const results = all(defaults);
  // The duct perimeter is 1.6 m. Each detour adds twice its offset in metres.
  const expected = [
    [2, -250, 2730, 19.2, 12, 0, [9984, 4560, 0, 0], 14544],
    [0, 140, 2340, 20.448, 12.78, 4, [10632.96, 4856.4, 1920, 600], 18009.36],
    [0, 110, 2730, 21.184, 13.24, 4, [11015.68, 5031.2, 1920, 600], 18566.88],
  ];
  assert.equal(results.length, expected.length);
  for (const [i, r] of results.entries()) {
    const [clashes, gap, headroom, area, pipe, bends, items, cost] = expected[i];
    assert.deepEqual([r.idx, r.clashes, r.gap, r.headroom], [i, clashes, gap, headroom]);
    near(r.area, area);
    near(r.pipe, pipe);
    assert.deepEqual(r.bends, [bends, bends]);
    assert.equal(r.items.length, 4);
    items.forEach((v, j) => near(r.items[j], v));
    assert.equal(r.cost, cost);
  }
  assert.deepEqual(
    results.filter((r) => r.fit).map((r) => r.idx),
    [drop, split],
  );
  assert.deepEqual(results[0].issues.map((r) => [r.x, r.y]).sort(), [
    ['FW-04', 'B-01'],
    ['SD-04', 'B-01'],
  ]);
  assert.equal(results[2].headroom - results[1].headroom, 390);
  near(results[2].cost - results[1].cost, 557.52);
});

test('one result per object pair, only non-clear pairs retained in the issue list', () => {
  for (const r of all(inputs({ gap: 150 }))) {
    assert.equal(r.ranges.length, 13);
    assert.equal(new Set(r.ranges.map((q) => [q.x, q.y].join('/'))).size, 13);
    assert.deepEqual(
      r.issues,
      r.ranges.filter((q) => q.d < 150),
    );
    assert.equal(r.clashes, r.issues.filter((q) => q.d < 0).length);
  }
});

test('physical overlap, face contact, soft conflict and exact gap are distinct', () => {
  // The straight duct top is 3030 mm. Vary only the centre beam soffit.
  for (const [depth, gap, issue] of [
    [580, -10, 'Clash'],
    [570, 0, 'Contact'],
    [530, 40, 'Gap short'],
    [520, 50, 'Clear'],
  ]) {
    const r = study(inputs({ depth }), straight);
    const q = clearance(r, 'SD-04', 'B-01');
    assert.equal(q.d, gap);
    assert.equal(q.issue, issue);
    assert.equal(r.clashes, gap < 0 ? 1 : 0);
    assert.equal(r.fit, gap >= 50);
  }
});

test('side boundary contributes to the required gap for split lanes', () => {
  for (const [shift, gap, label] of [
    [950, 50, 'Clear'],
    [960, 40, 'Gap short'],
    [1000, 0, 'Contact'],
    [1010, -10, 'Clash'],
  ]) {
    const r = study(inputs({ shift }), split);
    const q = clearance(r, 'SD-04', 'Side limit');
    assert.deepEqual([q.d, q.issue, r.fit], [gap, label, shift <= 950]);
  }
  const narrow = study(inputs({ width: 2600, shift: 800 }), split);
  assert.equal(clearance(narrow, 'SD-04', 'Side limit').issue, 'Contact');
});

test('round pipe uses the distance to a beam corner instead of an enclosing square', () => {
  // Centre is 50 mm sideways and 70 mm below the corner. The radius is 80 mm.
  const r = study(inputs({ depth: 670, spine: 960, shift: 300, ductW: 300 }), split);
  const q = clearance(r, 'FW-04', 'B-01');
  near(q.d, Math.hypot(50, 70) - 80);
  assert.equal(q.issue, 'Gap short');
});

test('the slab underside is an upper limit even when a run clears the entire slab from above', () => {
  const p = inputs({ slab: 3200, pipeZ: 3500, ductZ: 3500, ductH: 200, gap: 30 });
  for (const r of all(p)) {
    assert.equal(r.fit, false);
    assert.equal(clearance(r, 'SD-04', 'F-05').d, -400);
    assert.equal(clearance(r, 'FW-04', 'F-05').d, -380);
  }
  assert.equal(fitOffset(p, drop), null);
  assert.equal(fitOffset(p, split), null);
});

test('a vertical offset cannot be shorter than the wider of the two vertical profiles', () => {
  const settings = { pipeD: 240, ductH: 200, ductZ: 2770, pipeZ: 2720, depth: 500 };
  assert.throws(() => inputs({ ...settings, drop: 200 }));
  const p = inputs({ ...settings, drop: 240 });
  assert.equal(study(p, drop).fit, true);
  assert.equal(fitOffset(p, drop), 240);
});

test('a pipe at exactly the specified diagonal clearance does not incur a false gap issue', () => {
  // The 45 x 200 mm right triangle has hypotenuse 205 mm. Deduct a 55 mm radius.
  const p = inputs({
    pipeD: 110,
    ductW: 300,
    ductZ: 2710,
    depth: 540,
    spine: 970,
    shift: 300,
    gap: 150,
  });
  const r = study(p, split);
  assert.equal(clearance(r, 'FW-04', 'B-01').issue, 'Clear');
  near(r.gap, 150);
  assert.equal(r.fit, true);
  assert.equal(fitOffset(p, split), 300);
});

test('the vertical turn extends along the corridor by half the duct height at either end', () => {
  // 600 mm to the nearest transverse beam face minus 150 mm to the outer turn edge.
  const r = study(defaults, drop);
  for (const id of ['B-02', 'B-03']) {
    near(clearance(r, 'SD-04', id).d, Math.sqrt(450 ** 2 + 110 ** 2));
  }
});

test('service separation at the unchanged endpoints can rule out every layout', () => {
  // 480 mm between centre lines minus half of each outer envelope = 10 mm.
  const p = inputs({ ductW: 700, shift: 700, pipeD: 240 });
  for (const r of all(p)) {
    const q = clearance(r, 'SD-04', 'FW-04');
    assert.deepEqual([q.d, q.issue, r.fit], [10, 'Gap short', false]);
  }
  assert.equal(fitOffset(p, drop), null);
  assert.equal(fitOffset(p, split), null);
});

test('headroom equality passes and a taller target eliminates otherwise clear routes', () => {
  for (const [target, ids] of [
    [2340, [drop, split]],
    [2350, [split]],
    [2730, [split]],
    [2740, []],
  ]) {
    const routes = all(inputs({ target }));
    assert.deepEqual(
      routes.filter((r) => r.fit).map((r) => r.idx),
      ids,
    );
    for (const r of routes.slice(1)) {
      assert.equal(r.issues.length, 0);
      assert.equal(r.status, ids.includes(r.idx) ? 'Fits' : 'Too low');
    }
  }
  assert.equal(study(inputs({ depth: 1100 }), split).headroom, 2500, 'the beam controls clearance');
  assert.equal(study(inputs({ pipeZ: 2600 }), split).headroom, 2520, 'the pipe controls clearance');
});

test('geometry and costs update independently when dimensions or unit rates change', () => {
  const p = inputs({ length: 14000, width: 3200, ductW: 600, ductH: 360, drop: 400 });
  const r = study(p, drop);
  near(r.pipe, 14.8);
  near(r.area, 28.416);
  assert.equal(r.headroom, 2300);
  assert.deepEqual(r.model.boxes[0].min, [4200, 1300, 2780]);
  const adjusted = study(inputs({ ...p, ductRate: 1, pipeRate: 2, ductBend: 0, pipeBend: 0 }), drop);
  assert.equal(adjusted.cost, 58.02, 'sum the line items and round the estimate to cents');
  assert.deepEqual(adjusted.model, r.model);
  assert.deepEqual(adjusted.ranges, r.ranges);
});

test('offset search returns the first admissible 10 mm step or null', () => {
  assert.equal(fitOffset(defaults, straight), null);
  assert.equal(fitOffset(defaults, drop), 300);
  assert.equal(fitOffset(defaults, split), 500);
  // The deeper beam needs 430 mm under it, and the wider one needs 550 mm beside it.
  for (const [idx, key, changes, expected] of [
    [drop, 'drop', { depth: 950, target: 2200 }, 430],
    [split, 'shift', { spine: 1000 }, 550],
  ]) {
    const p = inputs(changes);
    assert.equal(fitOffset(p, idx), expected);
    assert.equal(study(inputs({ ...p, [key]: expected - 10 }), idx).fit, false);
    assert.equal(study(inputs({ ...p, [key]: expected }), idx).fit, true);
  }
  assert.equal(fitOffset(inputs({ target: 2440 }), drop), null);
  assert.equal(fitOffset(inputs({ gap: 120 }), split), null);
  assert.equal(fitOffset(inputs({ target: 2740 }), split), null);
});

test('input validation rejects missing, non-finite, fractional, out-of-bound and impossible offsets', () => {
  assert.deepEqual(validate({ ...defaults, extra: true }), defaults);
  assert.throws(() => validate(null));
  assert.throws(() => validate({}));
  for (const [name, [, , min, max, step]] of Object.entries(fields)) {
    for (const invalid of [
      undefined,
      NaN,
      Infinity,
      String(min),
      min - step,
      max + step,
      min + step / 2,
    ]) {
      assert.throws(() => inputs({ [name]: invalid }), `reject ${name}=${invalid}`);
    }
  }
  assert.throws(() => inputs({ drop: 290 }), /duct height/i);
  assert.throws(() => inputs({ shift: 490 }), /duct width/i);
  assert.doesNotThrow(() => inputs({ drop: 300, shift: 500 }));
});
