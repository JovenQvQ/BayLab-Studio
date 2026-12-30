// Additional, separately reported clearance checks for the two example bays.
// Every fixed run spans the full bay. Projecting the moving legs into Y/Z
// therefore tests both turns as well as the central and end runs.
import { legs, midPoint, signedGap, study, offsetLabel } from './core.mjs';
import { review, east, fixedCase } from './search.mjs';
import { fmt } from './draw.mjs';
import { csv } from './exchange.mjs';

const dimensions = [
  'length',
  'width',
  'slab',
  'depth',
  'spine',
  'cross',
  'ductW',
  'ductH',
  'ductZ',
  'pipeD',
  'pipeZ',
];
export function sourceBay(p) {
  if (dimensions.every((k) => p[k] === review[k])) return 'West';
  if (dimensions.every((k) => p[k] === east[k])) return 'East';
  return null;
}
export function nearby(p, route, mains) {
  const bay = sourceBay(p);
  if (!bay) return null;
  const checks = mains.flatMap((main) => {
    const { y, z, width, height, radius } = main;
    const h = radius ? 0 : height / 2;
    const w = radius ? 0 : width / 2;
    const fixed = { min: [0, y - w, z - h], max: [p.length, y + w, z + h], radius };
    return route.model.routes.map((run) => {
      const gap = Math.min(...legs(run).map((x) => signedGap(x, fixed)));
      return {
        main,
        run: run.id,
        gap,
        finding:
          gap < 0 ? 'Overlap' : gap === 0 ? 'Contact' : gap < route.required ? 'Gap short' : 'Clear',
      };
    });
  });
  const hits = checks.filter((x) => x.gap < 0).length;
  const short = checks.filter((x) => x.gap >= 0 && x.gap < route.required).length;
  const smallest = Math.min(...checks.map((x) => x.gap));
  const status =
    [
      hits && hits + (hits === 1 ? ' overlap' : ' overlaps'),
      short && short + (short === 1 ? ' short gap' : ' short gaps'),
    ]
      .filter(Boolean)
      .join(' · ') || 'All 6 clear';
  return { bay, checks, hits, short, smallest, status };
}

// Reuse each service result across the other service's many possible offsets.
export function screenRoutes(p, scan, mains) {
  if (!sourceBay(p)) return null;
  const byDuct = new Map(),
    byPipe = new Map();
  const rows = [];
  let overlap = 0,
    short = 0;
  for (const c of scan.candidates) {
    if (!byDuct.has(c.d) || !byPipe.has(c.f)) {
      const { checks } = nearby(p, study(p, 3, [c.d, c.f]), mains);
      const minimum = (id) => Math.min(...checks.filter((r) => r.run === id).map((r) => r.gap));
      byDuct.set(c.d, minimum('SD-04'));
      byPipe.set(c.f, minimum('FW-04'));
    }
    const extra = Math.min(byDuct.get(c.d), byPipe.get(c.f));
    if (extra < 0) overlap++;
    else if (extra < p.gap + p.reserve) short++;
    rows.push({ ...c, extra });
  }
  return { rows, overlap, short, pass: rows.length - overlap - short };
}

export function contextCsv(p, route, report) {
  return csv([
    [
      'Level 04 bay',
      'Duct mm (+side / -down)',
      'Pipe mm (+side / -down)',
      'Bay checks',
      'Moving service',
      'Fixed IFC tag',
      'Fixed GlobalId',
      'Minimum gap mm or overlap',
      'Required mm',
      'Extra check',
    ],
    ...report.checks.map((r) => [
      report.bay,
      ...route.spec,
      route.status,
      r.run,
      r.main.tag,
      r.main.guid,
      r.gap < 0 ? 'Overlap' : +r.gap.toFixed(5),
      route.required,
      r.finding,
    ]),
  ]);
}

function sectionDetail(p, s, mains, checks) {
  const [duct, pipe] = s.model.routes;
  const [, dy, dz] = midPoint(duct),
    [, fy, fz] = midPoint(pipe);
  const scale = 0.226;
  const X = (y) => 41 + scale * y,
    Y = (z) => 55 + scale * (3150 - z);
  const floor = Math.min(dz - duct.height / 2, fz - pipe.height / 2, p.slab - p.depth);
  const base = Y(floor) + 44;
  const label = (x, y, t, c = '#334f59') =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" fill="' +
    c +
    '" text-anchor="middle" font-size="15" font-weight="600">' +
    t +
    '</text>';
  const line = (x, y, end, ey, c) =>
    '<path d="M' +
    x +
    ',' +
    y +
    ' L' +
    end +
    ',' +
    ey +
    '" stroke="' +
    c +
    '" fill="none" stroke-width="1.4"/>';
  const box = (x, y, w, h, c) =>
    '<rect x="' +
    (x - w / 2) +
    '" y="' +
    (y - h / 2) +
    '" width="' +
    w +
    '" height="' +
    h +
    '" stroke="' +
    c +
    '" stroke-width="2" fill="' +
    c +
    '" fill-opacity=".24"/>';
  const circle = (x, y, r, c) =>
    '<circle cx="' +
    x +
    '" cy="' +
    y +
    '" r="' +
    r +
    '" stroke="' +
    c +
    '" stroke-width="2" fill="' +
    c +
    '" fill-opacity=".32"/>';
  let svg =
    '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Section through B-01. Fixed service tags above, trial duct and fire pipe below." font-family="Inter,sans-serif" viewBox="0 0 760 ' +
    (base + 20) +
    '">';
  const soffit = Y(p.slab - p.depth);
  svg +=
    box(X(1500), (soffit + 9) / 2, p.spine * scale, soffit - 9, '#8296a8') + label(380, 38, 'B-01');
  for (const y of [0, 3000]) svg += line(X(y), 47, X(y), base - 20, '#bfcfdb');
  const color = (tag, fallback) =>
    checks.some((x) => (x.main.tag === tag || x.run === tag) && x.gap < 0) ? '#bd2545' : fallback;
  for (const [i, o] of mains.entries()) {
    const c = color(o.tag, ['#2f6eb2', '#933b76', '#886322'][i]),
      x = X(o.y),
      y = Y(o.z);
    const tx = [93, 554, 685][i];
    svg += line(tx, 37, x, y - (scale * o.height) / 2, c) + label(tx, 30, o.tag, c);
    svg += o.radius
      ? circle(x, y, scale * o.radius, c)
      : box(x, y, o.width * scale, o.height * scale, c);
  }
  const dc = color(duct.id, '#007c77'),
    pc = color(pipe.id, '#bb5017');
  svg +=
    box(X(dy), Y(dz), scale * duct.width, scale * duct.height, dc) +
    circle(X(fy), Y(fz), (scale * pipe.width) / 2, pc);
  for (const [y, z, r, name, c] of [
    [dy, dz, duct.height / 2, 'Smoke duct', dc],
    [fy, fz, pipe.width / 2, 'Fire pipe', pc],
  ]) {
    const anchor = Math.min(675, Math.max(86, X(y)));
    svg += line(X(y), Y(z - r), anchor, base - 18, c) + label(anchor, base, name, c);
  }
  return svg + '</svg>';
}

export function makeNearby(mains, save, inspect) {
  const $ = (id) => document.getElementById(id);
  const panel = $('nearby');
  let preview = 'current',
    last,
    snapshot,
    prior,
    assessment;
  function refreshScreen() {
    if (!panel.open || panel.hidden || !last) return;
    const [p, , scan] = last;
    if (prior !== scan) {
      prior = scan;
      assessment = screenRoutes(p, scan, mains);
      const { pass, short, overlap, rows } = assessment;
      $('extraTotal').textContent = rows.length
        ? fmt(pass) +
          ' of ' +
          fmt(rows.length) +
          ' bay layouts also clear these three runs. ' +
          fmt(overlap) +
          ' overlap and ' +
          fmt(short) +
          ' fall short without overlapping.'
        : 'No layout passes the two-service bay checks.';
      $('extraAll').hidden = !rows.length;
    }
  }
  $('extraAll').onclick = () => {
    const { p, report } = snapshot;
    const need = p.gap + p.reserve;
    save(
      csv([
        [
          'Bay',
          'Duct mm (+side / -down)',
          'Pipe mm (+side / -down)',
          'Headroom mm',
          'Cost HKD',
          'Bay gap mm',
          'Extra gap mm or overlap',
          'Required mm',
          'All six extra checks',
        ],
        ...assessment.rows.map((c) => [
          report.bay,
          c.d,
          c.f,
          c.headroom,
          c.cost,
          +c.gap.toFixed(5),
          c.extra < 0 ? 'Overlap' : +c.extra.toFixed(5),
          need,
          c.extra < 0 ? 'Overlap' : c.extra < need ? 'Short' : 'Pass',
        ]),
      ]),
      'text/csv;charset=utf-8',
      report.bay + '-all-nearby.csv',
    );
  };
  function render(p, selected, scan) {
    last = [p, selected, scan];
    panel.hidden = !sourceBay(p);
    if (panel.hidden) {
      panel.open = false;
      preview = 'current';
      return;
    }
    const { d, f } = fixedCase.robust;
    const s = preview === 'current' ? selected : study(p, 3, preview === 'trial' ? [800, 800] : [d, f]);
    const report = nearby(p, s, mains);
    snapshot = { p, s, report };
    refreshScreen();
    $('extraStatus').className = 'status ' + (report.hits ? 'bad' : report.short ? 'warn' : 'ok');
    $('extraStatus').textContent = report.status;
    document
      .querySelectorAll('[data-preview]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preview === preview)));
    $('extraSpec').textContent =
      (preview === 'current' ? 'Selected · ' : 'Preview · ') +
      report.bay +
      ' · Duct ' +
      offsetLabel(s.spec[0]) +
      ' · Pipe ' +
      offsetLabel(s.spec[1]) +
      ' · Bay checks · ' +
      s.status;
    $('extraDrawing').innerHTML = sectionDetail(p, s, mains, report.checks);
    $('extraRows').innerHTML = mains
      .map((m, i) => {
        const values = report.checks.slice(i * 2, i * 2 + 2);
        return (
          '<tr><th scope="row">' +
          m.name +
          '<button class="link" data-main="' +
          i +
          '" aria-label="Inspect IFC ' +
          m.tag +
          '">' +
          m.tag +
          ' ↗</button></th>' +
          values
            .map(
              (r) =>
                '<td class="' +
                (r.finding === 'Clear' ? '' : 'danger') +
                '">' +
                (r.gap < 0
                  ? 'Overlap'
                  : r.gap === 0
                    ? 'Contact'
                    : fmt(r.gap, Number.isInteger(r.gap) ? 0 : 2) + (r.gap < s.required ? ' ↓' : '')) +
                '</td>',
            )
            .join('') +
          '</tr>'
        );
      })
      .join('');
    const failures = report.checks.filter((r) => r.finding !== 'Clear');
    const reasons = failures.map(
      (r) =>
        (r.run === 'SD-04' ? 'Duct' : 'Pipe') + ' / ' + r.main.tag + ' · ' + r.finding.toLowerCase(),
    );
    $('extraReason').textContent =
      (reasons.length
        ? reasons.join('. ') + '.'
        : 'Smallest extra gap is ' +
          fmt(report.smallest, Number.isInteger(report.smallest) ? 0 : 2) +
          ' mm.') +
      ' Required gap is ' +
      s.required +
      ' mm. ' +
      (s.fit && report.hits
        ? 'The beam check passes, yet the services collide.'
        : !s.fit
          ? 'This route still fails the bay checks.'
          : 'Check branches, supports and access separately.');
  }
  function select(value) {
    preview = value;
    render(...last);
  }
  for (const b of document.querySelectorAll('[data-preview]'))
    b.onclick = () => select(b.dataset.preview);
  panel.ontoggle = () => {
    refreshScreen();
    if (!panel.open && preview !== 'current') select('current');
  };
  $('extraRows').onclick = (e) => {
    const btn = e.target.closest('[data-main]');
    if (btn) inspect(mains[Number(btn.dataset.main)].tag);
  };
  $('extraCsv').onclick = () => {
    const { p, s, report } = snapshot;
    save(
      contextCsv(p, s, report),
      'text/csv;charset=utf-8',
      report.bay + '-nearby-' + s.spec.join('_') + '.csv',
    );
  };
  return {
    update(p, s, scan) {
      if (!last || last[2] !== scan || last[1].idx !== s.idx || last[1].spec.join() !== s.spec.join())
        preview = 'current';
      render(p, s, scan);
    },
    showSelected() {
      panel.open = true;
      select('current');
      panel.scrollIntoView({ block: 'center' });
      panel.querySelector('summary').focus({ preventScroll: true });
    },
    trial() {
      panel.open = true;
      select('trial');
      panel.scrollIntoView({ block: 'center' });
    },
  };
}
