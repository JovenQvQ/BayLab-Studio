import { midPoint, signedGap } from './core.mjs';
// Illustrative vector views derived directly from the same geometry as the IFC.
export const fmt = (v, d = 0) =>
  v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const price = (v, d = 0) => 'HK$' + fmt(v, d);
const ink = '#253949',
  grey = '#637588',
  blue = '#159795',
  orange = '#ee6437',
  red = '#cf2942';
function start(w, h, label) {
  return (
    '<svg role="img" aria-label="' +
    label +
    '" xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" font-family="Inter,Arial,sans-serif" fill="' +
    ink +
    '"><defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#e8eef3"/><line x1="0" x2="0" y1="0" y2="7" stroke="#b5c4ce" stroke-width="1.4"/></pattern></defs>'
  );
}
function text(x, y, val, c = ink, size = 14, align = 'middle') {
  return (
    '<text x="' +
    x +
    '" y="' +
    y +
    '" text-anchor="' +
    align +
    '" font-size="' +
    size +
    '" font-weight="550" fill="' +
    c +
    '">' +
    val +
    '</text>'
  );
}
function line(x1, y1, x2, y2, c = grey, w = 1, dash = 'none') {
  return (
    '<line x1="' +
    x1 +
    '" y1="' +
    y1 +
    '" x2="' +
    x2 +
    '" y2="' +
    y2 +
    '" stroke="' +
    c +
    '" stroke-width="' +
    w +
    '" stroke-dasharray="' +
    dash +
    '"/>'
  );
}
function rect(x, y, w, h, f, c = grey) {
  return (
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    w +
    '" height="' +
    h +
    '" fill="' +
    f +
    '" stroke="' +
    c +
    '" stroke-width="1.4"/>'
  );
}
function dim(x, a, b, label, c) {
  return (
    line(x, a, x, b, c, 1.4) +
    [a, b].map((y) => line(x - 6, y + 4, x + 6, y - 4, c, 1.4)).join('') +
    '<g transform="translate(' +
    (x + 20) +
    ',' +
    (a + b) / 2 +
    ') rotate(-90)">' +
    text(0, 0, label, c, 15) +
    '</g>'
  );
}
function hdim(x1, x2, y, label) {
  return (
    line(x1, y, x2, y) +
    [x1, x2].map((x) => line(x - 4, y + 5, x + 4, y - 5)).join('') +
    text((x1 + x2) / 2, y - 8, label, grey)
  );
}
export function cutInfo(p, s, index = 2) {
  const [centre, left, right] = s.model.boxes,
    mid = p.length * 0.5;
  const beam = [null, left, centre, right, null][index];
  const x = [
    (left.max[0] - 1000) / 2,
    left.max[0] - 200,
    mid,
    right.min[0] + 200,
    p.length - (left.max[0] - 1000) / 2,
  ][index];
  const [d, f] = s.model.routes,
    at = (r) => (!beam ? r.points[0] : midPoint(r)),
    dr = at(d),
    fr = at(f);
  const height = Math.min(
    beam ? beam.min[2] : Infinity,
    dr[2] - d.height / 2 - p.under,
    fr[2] - f.height / 2 - p.under,
  );
  const label = ['Entry', 'B-02', 'B-01', 'B-03', 'Exit'][index];
  return { x, beam, d, f, dr, fr, height, label };
}
// The section cuts are all on a straight run. Highlight a service only
// when the profile at this cut overlaps an obstacle or the other profile.
// The table underneath the view always reports the full 3D study.
export function sectionClashes(p, s, index = 2) {
  const { beam, d, f, dr, fr } = cutInfo(p, s, index);
  const rect = (y0, z0, y1, z1, radius = 0) => ({ min: [0, y0, z0], max: [1, y1, z1], radius });
  const a = rect(dr[1] - d.width / 2, dr[2] - d.height / 2, dr[1] + d.width / 2, dr[2] + d.height / 2);
  const b = rect(fr[1], fr[2], fr[1], fr[2], f.width / 2);
  const obstruction = beam && rect(beam.min[1], beam.min[2], beam.max[1], beam.max[2]);
  const hits = new Set();
  for (const [r, o] of [
    [d, a],
    [f, b],
  ]) {
    if (
      o.max[2] + o.radius > p.slab ||
      o.min[2] - o.radius < 0 ||
      o.min[1] - o.radius < 0 ||
      o.max[1] + o.radius > p.width ||
      (obstruction && signedGap(o, obstruction) < 0)
    )
      hits.add(r.id);
  }
  if (signedGap(a, b) < 0) {
    hits.add(d.id);
    hits.add(f.id);
  }
  return hits;
}
export function section(p, s, index = 2) {
  const { width: W, slab: S } = p;
  const { x: station, beam, d, f, dr, fr, height, label } = cutInfo(p, s, index);
  const scale = Math.min(332 / S, 385 / W),
    X = (v) => 396 + (v - W / 2) * scale,
    Y = (v) => 403 - v * scale;
  const x = X(0),
    x2 = X(W),
    top = Y(S),
    bench = Y(p.target),
    h = Y(height);
  let svg = start(800, 475, label + ' cross-section of ' + s.model.name);
  const hits = sectionClashes(p, s, index);
  const zone = (r, color) => (hits.has(r.id) ? red : color);
  svg += rect(x, top - 14, x2 - x, 14, 'url(#hatch)') + rect(x, 403, x2 - x, 14, 'url(#hatch)');
  if (beam)
    svg += rect(
      X(beam.min[1]),
      top,
      (beam.max[1] - beam.min[1]) * scale,
      (S - beam.min[2]) * scale,
      'url(#hatch)',
    );
  const info = beam
    ? beam.id + '  /  ' + (index === 2 ? p.spine + ' × ' + p.depth + ' mm' : p.cross + ' mm deep')
    : label + '  /  No beam';
  svg += text(396, top - 24, info, ink, 15);
  svg += line(x, top, x, 403, grey, 1, '4 4') + line(x2, top, x2, 403, grey, 1, '4 4');
  const dx = X(dr[1]),
    dy = Y(dr[2]),
    fx = X(fr[1]),
    fy = Y(fr[2]),
    dw = d.width * scale,
    dh = d.height * scale,
    r = (f.width / 2) * scale;
  svg += rect(dx - dw / 2, dy - dh / 2, dw, dh, zone(d, blue) + '42', zone(d, blue));
  for (let v of [-1, 1])
    svg += line(dx - dw / 2, dy - (v * dh) / 2, dx + dw / 2, dy + (v * dh) / 2, zone(d, blue), 1.2);
  svg +=
    '<circle cx="' +
    fx +
    '" cy="' +
    fy +
    '" r="' +
    r +
    '" fill="' +
    zone(f, orange) +
    '44" stroke="' +
    zone(f, orange) +
    '" stroke-width="3"/>';
  const dy1 = dy + 49,
    fy1 = fy + 49;
  svg +=
    line(dx, dy + dh / 2, x - 27, dy1, zone(d, blue), 1.3) +
    text(x - 32, dy1, 'SD-04', zone(d, '#00726f'), 15, 'end') +
    text(x - 32, dy1 + 19, d.width + ' × ' + d.height, grey, 13, 'end');
  svg +=
    line(fx, fy - r, x2 + 38, Math.max(top + 12, fy - 48), zone(f, orange), 1.3) +
    text(x2 + 44, Math.max(top + 12, fy - 48), 'FW-04', zone(f, '#a43d1b'), 15, 'start') +
    text(x2 + 44, Math.max(top + 12, fy - 48) + 19, 'Ø ' + f.width, grey, 13, 'start');
  const hc = height >= p.target ? '#007975' : red;
  svg +=
    line(x, bench, x2, bench, '#936328', 1.2, '6 4') +
    text(
      x + 11,
      Math.max(bench, h, dy1, fy1) + 29,
      'Target ' + fmt(p.target) + ' mm',
      '#906129',
      14,
      'start',
    );
  svg +=
    line(x - 4, h, x2 + 14, h, hc, 1.2, '3 3') + dim(x2 + 14, h, 403, fmt(height) + ' mm  clear', hc);
  svg += hdim(x, x2, 447, fmt(W) + ' mm') + text(x - 15, 406, 'FFL ±0', grey, 13, 'end');
  return svg + '</svg>';
}
export function plan(p, s, index = 2) {
  const scale = Math.min(714 / p.length, 298 / p.width),
    mid = 224,
    Y = (y) => mid + (p.width / 2 - y) * scale,
    X = (x) => 400 + (x - p.length / 2) * scale;
  let svg = start(800, 455, 'Plan of ' + s.model.name);
  svg += rect(X(0), Y(p.width), p.length * scale, p.width * scale, '#fff', '#bccbd6');
  for (const b of s.model.boxes.filter((v) => v.kind === 'beam')) {
    svg += rect(
      X(b.min[0]),
      Y(b.max[1]),
      (b.max[0] - b.min[0]) * scale,
      (b.max[1] - b.min[1]) * scale,
      'url(#hatch)',
    );
    const x = X((b.min[0] + b.max[0]) / 2);
    svg +=
      text(x, Y(p.width) - 26, b.id, grey) + line(x, Y(p.width) - 20, x, Y(b.max[1]), grey, 1, '3 4');
  }
  for (const r of s.model.routes) {
    const color = r.kind === 'pipe' ? orange : blue;
    let points = r.points.map((a) => X(a[0]) + ',' + Y(a[1])).join(' ');
    svg +=
      '<polyline points="' +
      points +
      '" fill="none" stroke="' +
      color +
      '" stroke-width="' +
      r.width * scale +
      '" stroke-linejoin="miter" opacity=".91"/><polyline points="' +
      points +
      '" fill="none" stroke="white" stroke-dasharray="6 4" stroke-width="1"/>';
  }
  svg += hdim(X(0), X(p.length), Y(0) + 47, fmt(p.length) + ' mm');
  const { x, label } = cutInfo(p, s, index);
  const cut = X(x);
  svg +=
    line(cut, Y(p.width) - 9, cut, Y(0) + 10, ink, 1.2, '7 4') +
    text(cut, Y(0) + 22, 'A', ink, 12) +
    text(400, Y(p.width) - 54, 'Section A  /  ' + label + ' at ' + fmt(x) + ' mm', grey, 14);
  return svg + '</svg>';
}
