// All coordinates and geometry inputs are millimetres. The floor finish datum is z=0.
export const fields = {
  length: ['Corridor length', 12000, 9000, 18000, 100],
  width: ['Corridor width', 3000, 2600, 4400, 50],
  slab: ['Slab underside', 3600, 3200, 4500, 10],
  cross: ['Cross-beam depth', 460, 250, 900, 10],
  depth: ['Centre beam depth', 820, 300, 1400, 10],
  spine: ['Centre beam width', 600, 300, 1000, 10],
  ductW: ['Duct width', 500, 300, 700, 10],
  ductH: ['Duct height', 300, 200, 500, 10],
  ductZ: ['Duct centre height', 2880, 2500, 3500, 10],
  pipeD: ['Pipe diameter', 160, 80, 240, 10],
  pipeZ: ['Pipe centre height', 2860, 2500, 3500, 10],
  drop: ['Vertical drop', 390, 200, 900, 10],
  shift: ['Lateral shift', 620, 300, 1100, 10],
  target: ['Headroom target', 2300, 2000, 3000, 10],
  gap: ['Required gap', 50, 10, 200, 10],
  reserve: ['Extra gap reserve', 0, 0, 150, 5],
  under: ['Zone below services', 0, 0, 250, 5],
  spool: ['Straight between bends', 0, 0, 200, 10],
  ductRate: ['Duct shell / m²', 520, 1, 50000, 1],
  pipeRate: ['Pipe / m', 380, 1, 50000, 1],
  ductBend: ['Duct bend / item', 480, 0, 50000, 1],
  pipeBend: ['Pipe bend / item', 150, 0, 50000, 1],
};
export const defaults = Object.freeze(
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v[1]])),
);
export const modes = ['initial', 'drop', 'shift'];
export const labels = ['Straight run', 'Local drop', 'Split lanes', 'Independent'];
export const requiredGap = (p) => p.gap + p.reserve;

// Signed offsets keep the two service choices independent.
// A negative number drops a service. A positive number moves it outwards.
export function offsets(p, idx, independent) {
  if (idx === 0) return [0, 0];
  if (idx === 1) return [-p.drop, -p.drop];
  if (idx === 2) return [p.shift, p.shift];
  if (
    idx !== 3 ||
    !Array.isArray(independent) ||
    independent.length !== 2 ||
    !independent.every(
      (v, i) =>
        Number.isInteger(v) &&
        v % 10 === 0 &&
        (v === 0 ||
          (v < 0
            ? -v >= (i ? p.pipeD : p.ductH) && -v <= 900
            : v >= (i ? p.pipeD : p.ductW) && v <= 1100)),
    )
  ) {
    throw Error('The independent offsets are outside the model range.');
  }
  return [...independent];
}
export function turnLength(p, i, v) {
  return v === 0 ? Infinity : Math.abs(v) - (i ? p.pipeD : v < 0 ? p.ductH : p.ductW);
}
export const offsetLabel = (v) =>
  v === 0 ? 'straight' : (v < 0 ? 'drop ' : 'shift ') + Math.abs(v) + ' mm';
export const midPoint = (r) => (r.points.length === 2 ? r.points[0] : r.points[2]);
export function validate(p) {
  if (!p || typeof p !== 'object') throw Error('Missing study inputs.');
  let obj = {};
  for (let [k, [name, , lo, hi, step]] of Object.entries(fields)) {
    let x = p[k];
    if (!Number.isFinite(x) || x < lo || x > hi || (x - lo) % step)
      throw Error(name + ' must be ' + lo + ' to ' + hi + ' in steps of ' + step + '.');
    obj[k] = x;
  }
  if (p.drop < Math.max(p.ductH, p.pipeD))
    throw Error('The drop must be at least the duct height and pipe diameter.');
  if (p.shift < p.ductW) throw Error('The shift must be at least the duct width.');
  return obj;
}
export function build(p, idx, independent) {
  const spec = offsets(p, idx, independent);
  const { length: L, width: W, slab: S, depth: D, cross: C, spine: B } = p;
  const mid = W / 2,
    a = Math.round(L * 0.3),
    b = L - a,
    elbow = a - 1000;
  const box = (id, kind, min, max) => ({ id, kind, min, max });
  const boxes = [
    box('B-01', 'beam', [a, mid - B / 2, S - D], [b, mid + B / 2, S]),
    box('B-02', 'beam', [a - 400, 0, S - C], [a, W, S]),
    box('B-03', 'beam', [b, 0, S - C], [b + 400, W, S]),
    box('F-04', 'slab', [0, 0, -160], [L, W, 0]),
    box('F-05', 'slab', [0, 0, S], [L, W, S + 160]),
  ];
  const routes = ['duct', 'pipe'].map((kind, i) => {
    let w = i ? p.pipeD : p.ductW,
      h = i ? p.pipeD : p.ductH;
    let y = mid + (i ? 230 : -250),
      z = i ? p.pipeZ : p.ductZ;
    const v = spec[i];
    let offY = y + (i ? 1 : -1) * Math.max(0, v),
      offZ = z + Math.min(0, v);
    let turns =
      v === 0
        ? []
        : [
            [elbow, y, z],
            [elbow, offY, offZ],
            [L - elbow, offY, offZ],
            [L - elbow, y, z],
          ];
    return {
      kind,
      id: i ? 'FW-04' : 'SD-04',
      width: w,
      height: h,
      points: [[0, y, z], ...turns, [L, y, z]],
    };
  });
  return { name: 'BayLab L04 - ' + labels[idx] + ' - illustrative corridor', boxes, routes };
}
// Axis-aligned duct legs have square-mitred unions. Pipe segments are
// represented by their centreline for distance tests, with a radial envelope.
export function legs(r) {
  return r.points.slice(1).map((q, i) => {
    const a = r.points[i],
      change = a.findIndex((x, k) => x !== q[k]);
    const vertical = r.points.some((v) => v[2] !== r.points[0][2]);
    const half =
      r.kind === 'duct' ? [vertical ? r.height / 2 : r.width / 2, r.width / 2, r.height / 2] : [0, 0, 0];
    const min = a.map((v, j) => Math.min(v, q[j]) - (j === 0 && i === 0 ? 0 : half[j]));
    const max = a.map(
      (v, j) => Math.max(v, q[j]) + (j === 0 && i === r.points.length - 2 ? 0 : half[j]),
    );
    return {
      min,
      max,
      radius: r.kind === 'pipe' ? r.width / 2 : 0,
      len: Math.abs(a[change] - q[change]),
    };
  });
}
export function signedGap(a, b) {
  const axis = a.min.map((n, i) => Math.max(n - b.max[i], b.min[i] - a.max[i]));
  const g = Math.max(...axis);
  return (
    (g > 0 ? Math.sqrt(axis.reduce((sum, x) => sum + Math.max(0, x) ** 2, 0)) : g) -
    (a.radius || 0) -
    (b.radius || 0)
  );
}
export function study(p, idx, independent) {
  const spec = offsets(p, idx, independent);
  const model = build(p, idx, spec),
    parts = model.routes.map(legs),
    ranges = [];
  const required = requiredGap(p);
  const check = (x, y, d) =>
    ranges.push({
      x,
      y,
      d,
      issue:
        d < 0
          ? 'Clash'
          : d === 0
            ? 'Contact'
            : d < p.gap
              ? 'Gap short'
              : d < required
                ? 'Reserve short'
                : 'Clear',
    });
  for (let [i, r] of model.routes.entries()) {
    for (let b of model.boxes)
      check(
        r.id,
        b.id,
        Math.min(
          ...parts[i].map((s) => (b.id === 'F-05' ? p.slab - s.max[2] - s.radius : signedGap(s, b))),
        ),
      );
    check(
      r.id,
      'Side limit',
      Math.min(...parts[i].map((s) => Math.min(s.min[1], p.width - s.max[1]) - s.radius)),
    );
  }
  check('SD-04', 'FW-04', Math.min(...parts[0].flatMap((a) => parts[1].map((b) => signedGap(a, b)))));
  const clashes = ranges.filter((v) => v.d < 0).length;
  const gap = Math.min(...ranges.map((v) => v.d));
  const heights = [
    ...parts.map((list, i) => [
      model.routes[i].id,
      Math.min(...list.map((s) => s.min[2] - s.radius)) - p.under,
    ]),
    ...model.boxes.filter((b) => b.kind === 'beam').map((b) => [b.id, b.min[2]]),
  ];
  const headroom = Math.min(...heights.map((h) => h[1]));
  const control = heights.filter((h) => h[1] === headroom).map((h) => h[0]);
  const straight = Math.min(...spec.map((v, i) => turnLength(p, i, v)));
  const lengths = parts.map((list) => list.reduce((sum, q) => sum + q.len, 0) / 1000);
  const area = ((2 * (p.ductW + p.ductH)) / 1000) * lengths[0],
    pipe = lengths[1];
  const bends = parts.map((q) => q.length - 1);
  const items = [area * p.ductRate, pipe * p.pipeRate, bends[0] * p.ductBend, bends[1] * p.pipeBend];
  const cost = +items.reduce((a, b) => a + b, 0).toFixed(2);
  const issues = ranges.filter((v) => v.issue !== 'Clear');
  const status = clashes
    ? clashes + (clashes > 1 ? ' clashes' : ' clash')
    : gap < p.gap
      ? 'Gap short'
      : gap < required
        ? 'Reserve short'
        : straight < p.spool
          ? 'Bends tight'
          : headroom < p.target
            ? 'Too low'
            : 'Fits';
  return {
    idx,
    spec,
    model,
    ranges,
    clashes,
    issues,
    gap,
    headroom,
    control,
    straight,
    required,
    area,
    pipe,
    bends,
    items,
    cost,
    status,
    fit: status === 'Fits',
  };
}
export function fitOffset(p, idx) {
  if (![1, 2].includes(idx)) return null;
  const key = modes[idx],
    min = idx === 1 ? Math.max(p.ductH, p.pipeD) : p.ductW;
  for (let v = min; v <= fields[key][3]; v += fields[key][4]) {
    let test = study({ ...p, [key]: v }, idx);
    if (test.fit) return v;
  }
  return null;
}
export function all(p) {
  return modes.map((_, idx) => study(p, idx));
}
