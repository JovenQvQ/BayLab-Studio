// The rays are perpendicular to the facade in plan. At a single section
// the opening head and the outer lower edge can both obstruct the glass.
export function shadow(pair, projection, angle) {
  if (
    !Number.isFinite(projection) ||
    projection < 0 ||
    !Number.isFinite(angle) ||
    angle < 0 ||
    angle >= 90
  )
    throw Error('Invalid projection or angle.');
  const slope = Math.tan((angle * Math.PI) / 180);
  const head = pair.recess * slope;
  const tip = (projection + pair.recess) * slope - pair.rise;
  const depth = Math.max(0, Math.min(pair.height, Math.max(head, tip)));
  const area = (projection * pair.width) / 1e6;
  const percentage = (100 * depth) / pair.height;
  return { slope, head, tip, depth, area, percentage, tipControls: tip > head, cost: area * pair.rate };
}
export function shadeStudy(pairs, projection, angle) {
  let cost = 0,
    area = 0,
    modelCost = 0;
  for (const pair of pairs) {
    const s = shadow(pair, projection, angle);
    cost += s.cost;
    area += s.area;
    modelCost += pair.amount;
  }
  const gain = cost - modelCost;
  return { area: +area.toFixed(4), cost: +cost.toFixed(2), gain: +gain.toFixed(2) };
}
export function firstDepth(pair, angle, target) {
  for (let p = 0; p <= 1400; p += 50) if (shadow(pair, p, angle).percentage + 1e-9 >= target) return p;
  return null;
}

export function shadeSection(pair, p, angle) {
  const result = shadow(pair, p, angle);
  const { depth, tipControls, slope } = result;
  const s = 0.13,
    x = 292,
    y = 103,
    g = x + pair.recess * s,
    top = y - pair.rise * s,
    edge = x - p * s;
  const base = y + pair.height * s,
    limit = y + depth * s;
  const a = tipControls ? edge : x,
    b = tipControls ? top : y,
    low = b + (g - a) * slope;
  const line = (x1, y1, x2, y2, c, dash = 'none', w = 1.3) =>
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
    '" stroke-dasharray="' +
    dash +
    '" stroke-width="' +
    w +
    '"/>';
  const label = (x, y, t, c = '#26444b', anchor = 'start', size = 13) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" fill="' +
    c +
    '" font-size="' +
    size +
    '" font-weight="560" text-anchor="' +
    anchor +
    '">' +
    t +
    '</text>';
  const rect = (x, y, w, h, c) =>
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + c + '"/>';
  const ang = (angle * Math.PI) / 180;
  const ray = '#b95b0b',
    grey = '#72878a',
    teal = '#087872';
  let svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 390" font-family="Inter, Arial, sans-serif" role="img" aria-label="Window section showing ' +
    result.percentage.toFixed(1) +
    ' percent of the glass shaded.">';
  svg += rect(0, 0, 560, 390, '#f8fbfb') + rect(0, 0, x, 390, '#fff9ed');
  svg +=
    label(20, 29, 'SOUTH  /  OUTSIDE', '#94602d', 'start', 11) +
    label(540, 29, 'ROOM', '#557077', 'end', 11);
  svg += rect(x, 0, 26, y, '#acbfc4') + rect(x, base, 26, 390 - base, '#acbfc4');
  if (p > 0) svg += rect(edge, top - pair.thickness * s, x - edge, pair.thickness * s, '#365462');
  svg += rect(g, y, 7, base - y, '#e1a638') + rect(g, y, 7, limit - y, '#087872');
  svg += line(x, y, x, base, grey, '4 5', 1);
  if (p) {
    svg += line(edge, 44, x, 44, grey) + line(edge, 39, edge, top - 18, grey) + line(x, 39, x, 52, grey);
    svg += label(Math.max(55, Math.min(245, (edge + x) / 2)), 36, p + ' mm', '#455e69', 'middle', 12);
  }
  const x3 = Math.max(a - 85, 8, a - (b - 54) / slope);
  svg += '<clipPath id="frame"><rect width="560" height="390"/></clipPath><g clip-path="url(#frame)">';
  svg += line(x3, b - (a - x3) * slope, g, low, ray, 'none', 2);
  svg += '<circle cx="' + a + '" cy="' + b + '" r="3.4" fill="' + ray + '"/>';
  if (low > base) svg += line(g, base, g, low, ray, '3 4');
  svg += '</g>';
  // A free ray and reference line make the angle legible at every projection.
  const ax = 145,
    ay = 304,
    L = 100;
  svg += line(23, ay, ax + 12, ay, '#a6a89f', '4 4');
  svg += line(ax - L * Math.cos(ang), ay - L * Math.sin(ang), ax, ay, ray, 'none', 2.5);
  svg +=
    '<path d="M ' +
    (ax - 38) +
    ' ' +
    ay +
    ' A 38 38 0 0 1 ' +
    (ax - 38 * Math.cos(ang)) +
    ' ' +
    (ay - 38 * Math.sin(ang)) +
    '" fill="none" stroke="' +
    ray +
    '" stroke-width="1.4"/>';
  svg += label(26, 333, angle + '° above horizontal', ray, 'start', 13);
  svg += label(347, 73, p ? 'Overhang underside' : 'Opening head', grey, 'start', 12);
  if (p) svg += label(347, 92, pair.rise + ' mm above glass', grey, 'start', 12);
  svg += line(g + 9, y, 333, y, grey) + line(g + 9, base, 333, base, grey);
  svg +=
    label(347, 148, 'Shaded glass', teal) +
    label(347, 173, Math.round(depth).toLocaleString('en-US') + ' mm', teal, 'start', 20);
  svg +=
    label(347, 249, 'Direct light', '#905210') +
    label(
      347,
      275,
      Math.round(pair.height - depth).toLocaleString('en-US') + ' mm',
      '#905210',
      'start',
      20,
    );
  svg += line(g + 7, limit, 334, limit, teal, 'none', 1.5);
  svg += label(347, 363, 'Recess ' + pair.recess + ' mm', grey, 'start', 12);
  return svg + '</svg>';
}
