// Shared segment geometry for the view, IFC writer and independent import checks.
// Local positions are relative to the first centreline point of the segment.
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) =>
  a.map((_, i) => a[(i + 1) % 3] * b[(i + 2) % 3] - a[(i + 2) % 3] * b[(i + 1) % 3]);
export const add = (a, b, t = 1) => a.map((v, i) => v + b[i] * t);

export function facesFor(w, h, length, d, u, prev, next, round) {
  const v = cross(d, u);
  const points = [],
    ids = [],
    unique = new Map();
  const profile = round
    ? Array.from({ length: 32 }, (_, i) => [Math.cos((i * Math.PI) / 16), Math.sin((i * Math.PI) / 16)])
    : [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
  const corners = profile.map(([i, j]) => u.map((n, k) => (n * i * w) / 2 + (v[k] * j * h) / 2));
  // Adjacent segments meet at a common bisector plane. At a zero-length
  // throat, collapse duplicate vertices before emitting the face loop.
  const ends = corners.map((p) => [prev ? -dot(p, prev) : 0, next ? length - dot(p, next) : length]);
  if (ends.some(([a, b]) => a > b + 1e-6)) throw Error('Segment is too short to join both bends');
  for (let end = 0; end < 2; end++)
    corners.forEach((p, j) => {
      const xyz = add(p, d, ends[j][end]).map((x) => Math.round(x * 1e6) / 1e6);
      const key = xyz.join(',');
      if (!unique.has(key)) {
        unique.set(key, points.length);
        points.push(xyz);
      }
      ids.push(unique.get(key));
    });
  const n = corners.length,
    indices = corners.map((_, i) => i);
  const sides = indices.map((i) => [i, (i + 1) % n, n + ((i + 1) % n), n + i]);
  const faces = [indices.slice().reverse(), indices.map((i) => i + n), ...sides]
    .map((face) => [...new Set(face.map((j) => ids[j]))])
    .filter((face) => face.length >= 3);
  return { points, faces };
}

export function segments(r) {
  const { points, width, height } = r;
  const runs = [];
  for (let j = 1; j < points.length; j++) {
    const start = points[j - 1],
      diff = add(points[j], start, -1);
    const length = Math.hypot(...diff);
    if (length < 1e-6) continue;
    if (diff.filter((n) => n !== 0).length !== 1) throw Error('Non-orthogonal route ' + r.id);
    const d = diff.map(Math.sign),
      u = d[1] ? [1, 0, 0] : [0, 1, 0];
    runs.push({ start, d, u, length });
  }
  if (!runs.length) throw Error('Empty route ' + r.id);
  return runs.map(({ start, d, u, length }, j) => {
    const turn = (other) => {
      if (!other || dot(other.d, d) !== 0) return null;
      if (!d[0] && !other.d[0] && width !== height)
        throw Error('A change of bend plane requires a transition.');
      return other.d;
    };
    const prev = turn(runs[j - 1]),
      next = turn(runs[j + 1]);
    const { points: vertices, faces } = facesFor(
      width,
      height,
      length,
      d,
      u,
      prev,
      next,
      r.kind === 'pipe',
    );
    const min = start.map((v, k) => v + Math.min(...vertices.map((q) => q[k])));
    const max = start.map((v, k) => v + Math.max(...vertices.map((q) => q[k])));
    return {
      tag: r.id + '-' + String(j + 1).padStart(2, '0'),
      start,
      d,
      u,
      length,
      mitre: Boolean(prev || next),
      vertices,
      faces,
      min,
      max,
    };
  });
}
