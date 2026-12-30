import { study, requiredGap, offsetLabel, fields } from './core.mjs';
import { fixedCase, stress, review, east } from './search.mjs';
import { fmt, price } from './draw.mjs';
const $ = (id) => document.getElementById(id);
const label = (d, f) => 'Duct ' + offsetLabel(d) + ' · Pipe ' + offsetLabel(f);
const style = ['Lowest cost', 'Most headroom', 'Largest gap'];
const priority = ['cost', 'height', 'gap'];
const gapText = (g) => fmt(g, Number.isInteger(g) ? 0 : 1);
export function drawChart(p, scan, onPick) {
  const { candidates, frontier, total, picks } = scan;
  $('chartCaption').textContent =
    fmt(candidates.length) + ' of ' + fmt(total) + ' layouts pass the two-service bay checks.';
  const box = $('diagram'),
    note = $('chartNote');
  if (!candidates.length) {
    box.innerHTML =
      '<div class="blank"><h3>No combination passes</h3><p>Inspect the rejection counts. Lowering the headroom target cannot resolve an overlap at a fixed endpoint.</p></div>';
    note.textContent =
      'Try reducing the target or changing the beam, service level or required separation. Recheck every constraint.';
    return;
  }
  const W = 820,
    H = 360,
    x0 = 95,
    y1 = 294,
    x1 = 795,
    y0 = 28,
    px = 2;
  const lo = picks.cost.cost,
    hi = candidates.at(-1).cost;
  const minH = Math.min(...candidates.map((v) => v.headroom)),
    maxH = picks.height.headroom;
  const pad = Math.max(12, (hi - lo) * 0.035),
    vertical = Math.max(12, (maxH - minH) * 0.065);
  const c0 = Math.max(0, lo - pad),
    c1 = hi + pad;
  const z0 = minH - vertical,
    z1 = maxH + vertical;
  const X = (v) => x0 + ((v - c0) / (c1 - c0)) * (x1 - x0),
    Y = (v) => y1 - ((v - z0) / (z1 - z0)) * (y1 - y0);
  let out =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" aria-label="Feasible headroom in millimetres plotted against cost in HKD" role="img" font-family="Plex,monospace" font-size="13" fill="#58707c">';
  for (let j = 0; j <= 4; j++) {
    const z = Math.round(z0 + ((z1 - z0) * j) / 4),
      y = Y(z);
    out +=
      '<path d="M' +
      x0 +
      ' ' +
      y +
      'H' +
      x1 +
      '" stroke="#dee7eb" stroke-dasharray="4 4"/><text x="84" text-anchor="end" y="' +
      (y + 4) +
      '">' +
      fmt(z) +
      '</text>';
    const c = Math.round(c0 + ((c1 - c0) * j) / 4);
    const txt = c >= 1000000 ? (c / 1000000).toFixed(3) + 'M' : fmt(c);
    out += '<text x="' + X(c) + '" text-anchor="middle" y="318">' + txt + '</text>';
  }
  out +=
    '<text x="21" y="164" text-anchor="middle" transform="rotate(-90,21,164)" font-family="Inter,sans-serif">Headroom (mm)</text><text x="440" y="350" text-anchor="middle" font-family="Inter,sans-serif">Cost (HK$)</text>';
  const buckets = new Map();
  for (const v of candidates) {
    const x = +X(v.cost).toFixed(1),
      y = +Y(v.headroom).toFixed(1);
    const key = Math.round(x / px) + '-' + Math.round(y / px);
    if (!buckets.has(key)) buckets.set(key, { x, y, v });
  }
  // Combine visually coincident dots. The CSV preserves every tested fit.
  const path = [...buckets.values()].map(({ x, y }) => 'M' + x + ' ' + y + 'h.01').join('');
  out +=
    '<path d="' +
    path +
    '" stroke="#8aaebd" stroke-width="4" opacity=".75" stroke-linecap="round" fill="none"/>';
  for (const v of frontier)
    out +=
      '<circle cx="' +
      X(v.cost) +
      '" cy="' +
      Y(v.headroom) +
      '" r="7" fill="#00796f" stroke="#fff" stroke-width="2"/>';
  out +=
    '<circle id="hoverDot" r="5" fill="#f37032" stroke="white" stroke-width="1.5" visibility="hidden"/></svg>';
  box.innerHTML = out;
  const svg = box.firstElementChild,
    hover = $('hoverDot');
  const initial =
    '<div class="chartKey"><i></i> Feasible designs <i></i> Cost and headroom frontier (' +
    frontier.length +
    ')</div><span>Choose a dot to inspect a route.</span>';
  note.innerHTML = initial;
  function locate(e) {
    const pos = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    let point = null,
      dist = 16;
    for (const b of buckets.values()) {
      const d = Math.hypot(pos.x - b.x, pos.y - b.y);
      if (d < dist) {
        point = b;
        dist = d;
      }
    }
    if (point) {
      const { x, y, v } = point;
      hover.setAttribute('cx', x);
      hover.setAttribute('cy', y);
      hover.setAttribute('visibility', 'visible');
      note.textContent =
        label(v.d, v.f) + '  /  ' + price(v.cost, 2) + '  /  ' + fmt(v.headroom) + ' mm clear';
      return v;
    }
    hover.setAttribute('visibility', 'hidden');
    note.innerHTML = initial;
  }
  svg.onpointermove = locate;
  svg.onpointerleave = () => {
    hover.setAttribute('visibility', 'hidden');
    note.innerHTML = initial;
  };
  svg.onclick = (e) => {
    const v = locate(e);
    if (v) onPick(v);
  };
}
export function makeDesign({ editLimit, choose, load, showMethod }) {
  const lim = ['target', 'gap', 'reserve', 'spool', 'under'];
  const labels = [
    'Headroom target',
    'Minimum gap',
    'Extra gap reserve',
    'Straight between bends',
    'Zone below services',
  ];
  $('limits').innerHTML = lim
    .map(
      (k, i) =>
        '<div class="control"><label for="lim-' +
        k +
        '">' +
        labels[i] +
        '</label><output for="lim-' +
        k +
        '" id="value-' +
        k +
        '"></output><input type="range" id="lim-' +
        k +
        '" min="' +
        fields[k][2] +
        '" max="' +
        fields[k][3] +
        '" step="' +
        fields[k][4] +
        '"></div>',
    )
    .join('');
  for (const k of lim) $('lim-' + k).oninput = (e) => editLimit(k, +e.target.value);
  $('showMethod').onclick = showMethod;
  const { separate, shared, robust } = fixedCase;
  const table = (heads, rows) =>
    '<thead><tr>' +
    heads.map((n) => '<th>' + n + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.map((row) => '<tr>' + row.map((n) => '<td>' + n + '</td>').join('') + '</tr>').join('') +
    '</tbody>';
  const metric = (l, r) => fmt(l) + ' / ' + fmt(r);
  $('repeatResults').innerHTML = table(
    [
      'Strategy',
      'West duct / pipe',
      'East duct / pipe',
      'Heights (mm)',
      'Min. gap (mm)',
      'Two bays (HK$)',
    ],
    [separate, shared, robust].map((r, i) => [
      ['Cheapest by bay', 'Cheapest shared', 'Largest shared gap'][i],
      metric(r.left.d, r.left.f),
      metric(r.right.d, r.right.f),
      metric(r.left.headroom, r.right.headroom),
      fmt(Math.min(r.left.gap, r.right.gap)),
      fmt(r.cost, 2),
    ]),
  );
  $('repeatNote').innerHTML =
    '<span>Negative values are drops. Positive values are side shifts, all in mm. The largest shared gap costs ' +
    price(robust.cost - shared.cost, 2) +
    ' more across the two bays than the cheapest shared route. It raises the controlling gap from ' +
    shared.gap +
    ' to ' +
    robust.gap +
    ' mm. Check space for real hangers and fittings before adopting it.</span>';
  for (const btn of document.querySelectorAll('[data-case]'))
    btn.onclick = () =>
      load(btn.dataset.case === 'west' ? review : east, 3, [robust.d, robust.f], 'section');
  let timer = 0;
  function draw(p, scan) {
    const { picks, candidates, total, rejected } = scan;
    for (const k of lim) {
      const el = $('lim-' + k);
      el.value = p[k];
      el.style.setProperty('--stop', ((p[k] - el.min) / (el.max - el.min)) * 100 + '%');
      $('value-' + k).textContent = fmt(p[k]) + ' mm';
    }
    const counts = [
      ['Hard overlap', rejected.clash],
      ['Gap or reserve', rejected.separation],
      ['Bend spacing', rejected.turns],
      ['Headroom', rejected.height],
      ['Pass', candidates.length],
    ];
    $('counts').innerHTML =
      '<h3>First failed check</h3>' +
      counts
        .map(([k, v]) => '<div class="split"><span>' + k + '</span><b>' + fmt(v) + '</b></div>')
        .join('');
    drawChart(p, scan, choose);
    $('downloadDesigns').disabled = !candidates.length;
    $('priorities').hidden =
      $('stressPanel').hidden =
      $('priorities').previousElementSibling.hidden =
        !picks.cost;
    clearTimeout(timer);
    if (!picks.cost) return;
    $('priorities').innerHTML = priority
      .map((k, i) => {
        const c = picks[k];
        return (
          '<article class="card pick"><h3>' +
          style[i] +
          '</h3><div class="answer">' +
          price(c.cost, 2) +
          '</div><p>' +
          label(c.d, c.f) +
          '</p><div class="split"><span>' +
          fmt(c.headroom) +
          ' mm clear · ' +
          gapText(c.gap) +
          ' mm gap</span></div><button class="btn" data-choice="' +
          k +
          '">View route</button></article>'
        );
      })
      .join('');
    for (const b of document.querySelectorAll('[data-choice]'))
      b.onclick = () => choose(picks[b.dataset.choice]);
    $('stressExplain').textContent =
      'Keep the lowest-cost route fixed, change one assumption, then search again. Revised rates round to whole HKD.';
    $('stress').innerHTML = '';
    timer = setTimeout(() => {
      const rows = stress(p, picks.cost).map(({ title, same, revised }) => {
        if (!same) return [title, 'Out of range', '—', '—', '—'];
        return [
          title,
          same.fit ? 'Fits' : same.status,
          fmt(same.cost, 2),
          revised ? label(revised.d, revised.f) : 'No fit',
          revised ? fmt(revised.cost, 2) : '—',
        ];
      });
      $('stress').innerHTML = table(
        ['One change', 'Fixed route', 'Fixed (HK$)', 'Revised choice', 'Revised (HK$)'],
        rows,
      );
    }, 110);
  }
  return { draw };
}
