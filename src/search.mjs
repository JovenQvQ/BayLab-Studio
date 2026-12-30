/*
  Exhaustively compare a finite, documented family of alignments.
  Each service may keep its original centreline, drop or move outwards.
  Pre-evaluate each service once, then test the separation for each pair.
  The final picks are re-evaluated by study() for the drawings and exports.
*/
import { study, legs, signedGap, requiredGap, turnLength, defaults, validate } from './core.mjs';

import { challenge } from './challenge.mjs';
export const review = Object.freeze({ ...defaults, target: 2400, reserve: 20, spool: 20 });
export const east = Object.freeze({ ...review, depth: 980, spine: 800 });
export const scenarios = [
  { name: 'West bay', note: '12 m bay · 820 mm deep beam', p: review },
  { name: 'East bay', note: 'A deeper, wider beam', p: east },
  {
    name: 'Additional supports',
    note: '20 mm reserved below both services',
    p: { ...review, under: 20 },
  },
  {
    name: 'Blocked crossing',
    note: 'Deeper cross-beams and high target',
    p: { ...review, cross: 750, target: 2600 },
  },
  { name: 'Shallow beam', note: 'Check whether a detour is needed', p: { ...review, depth: 480 } },
  { name: 'Original MVP', note: 'Original rules · 2,300 mm target', p: defaults },
  { name: 'Practice challenge', note: 'Meet a tighter gap and budget', p: challenge },
];
export function nameOf(p) {
  return (
    scenarios.find((s) => Object.keys(defaults).every((k) => s.p[k] === p[k]))?.name || 'Edited bay'
  );
}
export function domain(p, i) {
  const v = [0];
  for (let t = i ? p.pipeD : p.ductH; t <= 900; t += 10) v.push(-t);
  for (let t = i ? p.pipeD : p.ductW; t <= 1100; t += 10) v.push(t);
  return v;
}
function evaluateOne(p, i, v) {
  const s = study(p, 3, i ? [0, v] : [v, 0]);
  const r = s.model.routes[i],
    path = legs(r);
  const gap = Math.min(
    ...s.ranges.filter((d) => d.x === r.id && d.y !== s.model.routes[1].id).map((q) => q.d),
  );
  const height = Math.min(...path.map((q) => q.min[2] - q.radius)) - p.under;
  return { v, path, gap, height, spool: turnLength(p, i, v), cost: s.items[i] + s.items[i + 2] };
}
function between(a, b) {
  let gap = Infinity;
  for (const d of a.path) for (const f of b.path) gap = Math.min(gap, signedGap(d, f));
  return gap;
}
const costOrder = (a, b) =>
  a.cost - b.cost || b.headroom - a.headroom || b.gap - a.gap || a.d - b.d || a.f - b.f;
const heightOrder = (a, b) => b.headroom - a.headroom || costOrder(a, b);
const gapOrder = (a, b) => b.gap - a.gap || costOrder(a, b);
export function explore(p) {
  validate(p);
  const [duct, pipe] = [0, 1].map((i) => domain(p, i).map((v) => evaluateOne(p, i, v)));
  const required = requiredGap(p);
  const beam = p.slab - Math.max(p.depth, p.cross);
  const rejected = { clash: 0, separation: 0, turns: 0, height: 0 };
  const candidates = [];
  for (const d of duct)
    for (const f of pipe) {
      // The reasons are mutually exclusive. Count only the first failure.
      const gap = Math.min(d.gap, f.gap, between(d, f));
      if (gap < 0) {
        rejected.clash++;
        continue;
      }
      if (gap < required) {
        rejected.separation++;
        continue;
      }
      if (Math.min(d.spool, f.spool) < p.spool) {
        rejected.turns++;
        continue;
      }
      const headroom = Math.min(beam, d.height, f.height);
      if (headroom < p.target) {
        rejected.height++;
        continue;
      }
      candidates.push({ d: d.v, f: f.v, headroom, gap, cost: +(d.cost + f.cost).toFixed(2) });
    }
  candidates.sort(costOrder);
  const frontier = [];
  let high = null,
    wide = null;
  for (const a of candidates) {
    if (high === null || heightOrder(a, high) < 0) high = a;
    if (wide === null || gapOrder(a, wide) < 0) wide = a;
    // With cost ascending and ties ordered by height descending, each
    // new height record is a non-dominated cost/headroom combination.
    if (!frontier.length || a.headroom > frontier.at(-1).headroom) frontier.push(a);
  }
  const picks = { cost: candidates[0] || null, height: high, gap: wide };
  return {
    ductCount: duct.length,
    pipeCount: pipe.length,
    total: duct.length * pipe.length,
    rejected,
    candidates,
    frontier,
    picks,
  };
}
export function resultFor(p, candidate) {
  return candidate ? study(p, 3, [candidate.d, candidate.f]) : null;
}
export function stress(p, pick) {
  if (!pick) return [];
  const tests = [
    ['As modelled', {}],
    ['Beam 20 mm deeper', { depth: p.depth + 20 }],
    ['Extra 20 mm below services', { under: p.under + 20 }],
    ['Extra 20 mm gap reserve', { reserve: p.reserve + 20 }],
    ['Duct rate up 15%', { ductRate: Math.round((p.ductRate * 115) / 100) }],
  ];
  return tests.map(([title, delta]) => {
    try {
      const inputs = validate({ ...p, ...delta });
      const same = resultFor(inputs, pick),
        revised = explore(inputs).picks.cost;
      return { title, same, revised };
    } catch {
      return { title, same: null, revised: null };
    }
  });
}

// Require a common offset pair, not simply the same route family.
export function repeat(a, b) {
  const x = explore(a),
    y = explore(b);
  const ref = new Map(y.candidates.map((c) => [c.d + ',' + c.f, c]));
  const joint = [];
  for (const left of x.candidates) {
    const right = ref.get(left.d + ',' + left.f);
    if (!right) continue;
    joint.push({
      d: left.d,
      f: left.f,
      headroom: Math.min(left.headroom, right.headroom),
      gap: Math.min(left.gap, right.gap),
      cost: +(left.cost + right.cost).toFixed(2),
      left,
      right,
    });
  }
  joint.sort(costOrder);
  const separate =
    x.picks.cost && y.picks.cost
      ? {
          left: x.picks.cost,
          right: y.picks.cost,
          cost: +(x.picks.cost.cost + y.picks.cost.cost).toFixed(2),
        }
      : null;
  return {
    count: joint.length,
    separate,
    shared: joint[0] || null,
    robust: joint.slice().sort(gapOrder)[0] || null,
  };
}
export const fixedCase = repeat(review, east);
