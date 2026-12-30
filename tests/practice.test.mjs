import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { study } from '../src/core.mjs';
import { review, explore } from '../src/search.mjs';
import { challenge, assess, record, cap, requested } from '../src/challenge.mjs';
import { costLines, summary } from '../src/qto.mjs';
import { sectionClashes, cutInfo, section, plan } from '../src/draw.mjs';

const load = (name) => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'));
const rates = load('quantities/Rate-library.json');
const item = (tag, code, unit, amount, turns = 0) => ({
  tag,
  data: [
    {
      name: 'BayLab_Study',
      rows: [
        ['RateID', code],
        ['BendAllowance', turns],
        ['PracticeModel', true],
        ['Tag', tag],
      ],
    },
    { name: 'BayLab_Takeoff', rows: [[unit, amount]] },
  ],
});

test('red in section reflects only clashes at that cut, including the slab and side limits', () => {
  const hits = (p, id, pair) =>
    [0, 1, 2, 3, 4].map((i) => [...sectionClashes(p, study(p, id, pair), i)]);
  assert.deepEqual(hits(review, 0), [[], [], ['SD-04', 'FW-04'], [], []]);
  const lowSlab = { ...review, slab: 3200, ductZ: 3100 };
  assert.deepEqual(hits(lowSlab, 3, [-900, -700]), [['SD-04'], [], [], [], ['SD-04']]);
  assert.deepEqual(hits({ ...review, width: 2600 }, 3, [1100, 1100]), [
    [],
    ['SD-04', 'FW-04'],
    ['SD-04', 'FW-04'],
    ['SD-04', 'FW-04'],
    [],
  ]);
  const s = study(review, 3, [-320, 220]);
  for (const [i, x] of [1300, 3400, 6000, 8600, 10700].entries()) {
    const c = cutInfo(review, s, i);
    assert.equal(c.x, x);
    for (const svg of [section(review, s, i), plan(review, s, i)])
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
  }
});
test('the independent challenge has exactly two passing solutions on the 10 mm grid', () => {
  const run = explore(challenge);
  assert.equal(run.total, 18871);
  assert.equal(run.candidates.length, 2542);
  const winners = run.candidates.filter((c) => c.cost <= cap && c.gap >= requested);
  assert.deepEqual(winners, [
    { d: 590, f: 310, headroom: 2675, gap: 100, cost: 19652.08 },
    { d: 590, f: 320, headroom: 2675, gap: 110, cost: 19659.68 },
  ]);
  for (const c of run.candidates)
    assert.equal(assess(challenge, study(challenge, 3, [c.d, c.f])).success, winners.includes(c));
  const best = study(challenge, 3, [590, 310]);
  const start = load('studies/Practice-challenge.json');
  assert.deepEqual(start.inputs, challenge);
  assert.match(assess(challenge, study(challenge, 3, start.offsets)).reason, /283.84/);
  assert.match(assess(challenge, study(challenge, 3, [590, 290])).reason, /20.00 mm more/);
  assert.equal(assess({ ...challenge, pipeRate: 200 }, best).success, false);
  assert.match(
    record(challenge, best, 'Check actual hanger depth.'),
    /Meets the brief[\s\S]+FW-04 against B-01[\s\S]+19,652.08[\s\S]+Check actual hanger depth\./,
  );
});
test('takeoff uses the IFC quantities and carries one turn allowance as a second line', () => {
  const duct = item('04-W-SD-04-03', 'DU', 'Area', 10.88, 1);
  const lines = costLines(duct, rates);
  assert.deepEqual(
    lines.map((o) => [o.code, o.qty, o.cost]),
    [
      ['DU', 10.88, 5657.6],
      ['DB', 1, 480],
    ],
  );
  const pipe = item('pipe', 'FW', 'Length', 6800, 1);
  assert.deepEqual(
    costLines(pipe, rates).map((o) => [o.code, o.qty, o.cost]),
    [
      ['FW', 6.8, 2584],
      ['FB', 1, 150],
    ],
  );
  const parts = [
    ...[2.6, 0.52, 6.8, 0.52, 2.6].map((n, i) => item('D' + i, 'DU', 'Area', 1.6 * n, +(i < 4))),
    ...[2600, 360, 6800, 360, 2600].map((n, i) => item('F' + i, 'FW', 'Length', n, +(i < 4))),
    { tag: 'beam' },
  ];
  const bill = summary(parts, rates);
  assert.equal(bill.priced, 10);
  assert.equal(bill.all.length, 18);
  assert.equal(bill.total, 18202.88);
});
test('uncertain, incompatible and anonymous takeoff data stay unpriced', () => {
  const duct = item('D', 'DU', 'Area', 10.88);
  const ambiguous = structuredClone(duct);
  ambiguous.data[1].rows.push(['Length', 10]);
  const unrelated = structuredClone(duct);
  unrelated.data[0].rows[2][1] = 'FALSE';
  for (const invalid of [
    {},
    ambiguous,
    unrelated,
    { ...duct, tag: 'wrong' },
    item('tag', 'DU', 'Length', 100),
    item('tag', 'DU', 'Area', 0),
    item('tag', 'DU', 'Area', -1),
    item('tag', 'FW', 'Length', NaN),
    item('tag', 'unknown', 'Volume', 1),
  ])
    assert.deepEqual(costLines(invalid, rates), []);
});
