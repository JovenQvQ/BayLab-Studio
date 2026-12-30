// Shot list, camera paths and vector overlays for the 1920 × 1080 master.
const clamp = (x) => Math.min(1, Math.max(0, x)),
  ease = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a, b, u) => a.map((x, i) => x + (b[i] - x) * u);
const TAU = 2 * Math.PI;
export function shoot(j, t) {
  function dolly(view, start, stop, A, B, C, D, fov = 38, dx = 0, dy = 0, ortho = null) {
    const l = clamp((t - start) / (stop - start)),
      u = 0.78 * ease(l) + 0.22 * l;
    return { view, eye: mix(A, B, u), target: mix(C, D, u), dx, dy, fov, ortho };
  }
  function part(view, s, e, from, to, targ = [6, 1.5, 2.8], size = 5.7) {
    return dolly(view, s, e, from, to, targ, targ, 38, -307, 32, size);
  }
  function cut(view, center = 2.92, scale = 1.92) {
    return {
      ...part(view + '/section', 0, 1, [12, 1.5, center], [12, 1.5, center], [6, 1.5, center], scale),
      dy: 96,
    };
  }
  function route(view, s, e, start = -50, stop = -65, high = 28, r = 6.8, size = 8) {
    const progress = 0.25 * clamp((t - s) / (e - s)) + 0.75 * ease((t - s) / (e - s));
    const az = ((start + (stop - start) * progress) * TAU) / 360,
      elev = (high * TAU) / 360;
    return {
      ...part(view, s, e, [0, 0, 0], [0, 0, 0], [6, 1.5, view.includes('/') ? 2.9 : 1.94], size),
      eye: [
        6 + r * Math.cos(az) * Math.cos(elev),
        1.5 + r * Math.sin(az) * Math.cos(elev),
        2.9 + r * Math.sin(elev),
      ],
    };
  }
  if (j === 0) {
    if (t < 7.1)
      return {
        ...dolly('site', 0, 7.1, [96, -82, 57], [76, -76, 39], [26, 5, 15], [27, 5, 15], 38, 66, 14),
        sky: true,
      };
    return {
      ...dolly(
        'lobby',
        7.1,
        12.5,
        [30.48, -5.8, 1.7],
        [30.02, 3.2, 1.62],
        [30, 1.9, 2.52],
        [30, 12.2, 1.76],
        63,
      ),
      sky: true,
    };
  }
  if (j === 1) {
    if (t < 4.74)
      return dolly(
        'floor',
        0,
        4.74,
        [35, -19, 72],
        [33, -12, 66],
        [30, 12.5, 12.1],
        [30, 12.5, 12.1],
        38,
        0,
        0,
        39.5 - clamp(t / 4.75) * 2,
      );
    return dolly(
      'hall',
      4.74,
      12.5,
      [10.5, 12.44, 12.88],
      [17.02, 12.51, 12.94],
      [14.3, 12.5, 13.52],
      [21, 12.52, 13.94],
      67,
    );
  }
  if (j === 2) {
    if (t < 3.38) return route('West-before/detail', 0, 3.38, -48, -30, 29, 10, 9.3);
    return cut('West-before', 2.95, 1.92);
  }
  if (j === 3) {
    if (t < 6.85) return route('West-drop/detail', 0, 6.85, -53, -25, 13, 10, 8.68);
    if (t < 9.58) return cut('West-drop', 2.76, 2.5);
    return part('West-drop', 9.58, 18.5, [10, -8, 4.2], [8, -9, 3.6], [6, 1.5, 1.85], 10.88);
  }
  if (j === 4) {
    if (t < 5.82) return route('West-least-cost/detail', 0, 5.82, -30, -53, 34, 12, 10.1);
    if (t < 11) return cut('West-least-cost', 2.84, 2.32);
    return part('West-least-cost', 11, 18, [7.5, -9, 3.3], [9, -9, 4.1], [6, 1.5, 1.86], 10.88);
  }
  if (j === 5) {
    if (t < 5.86) return cut('East-copy', 2.84, 2.32);
    if (t < 10.55) return route('East-shared/detail', 5.86, 10.55, -42, -60, 47, 10, 11.2);
    return cut('East-shared', 2.95, 2.43);
  }
  if (j === 6) {
    if (t < 6.4) return cut('East-least-cost', 2.95, 2.43);
    if (t < 11.5) return cut('East-shared', 2.95, 2.43);
    return route('East-shared/pipe', 11.5, 17.5, 52, 73, 56, 12, 10.45);
  }
  if (j === 7) {
    if (t < 7.27) return route('East-shared/pipe', 0, 7.27, 73, 49, 56, 12, 10.45);
    return route('West-shared/measure', 7.27, 20, -54, -39, 46, 12, 11.2);
  }
  if (j === 8) {
    if (t < 4.07)
      return dolly(
        'Core-before',
        0,
        4.07,
        [37.09, 9.1, 17.5],
        [34.2, 8.8, 16],
        [32.15, 16.5, 13.12],
        [32.15, 16.5, 13.08],
        36,
        -246,
        42,
        6.96,
      );
    return part(
      t < 9.65 ? 'Core-before/detail' : 'Core-after/detail',
      4.07,
      17,
      [33.34, 10.5, 14.84],
      [31.1, 10.1, 14.5],
      [32.25, 16.25, 13.82],
      4.09,
    );
  }
  if (j === 9) {
    if (t < 6.71)
      return dolly(
        'yard',
        0,
        6.71,
        [32, -26, 74],
        [30, -13, 74],
        [30, -5, 1],
        [30, -5, 2],
        36,
        0,
        -15,
        46.9,
      );
    if (t < 12.32)
      return dolly(
        'hall',
        6.71,
        12.32,
        [38.2, 12.48, 12.84],
        [43, 12.5, 12.88],
        [42.9, 12.5, 14.1],
        [47, 12.5, 13.76],
        68,
      );
    return {
      ...dolly('site', 12.32, 21, [-8, -67, 36], [-34, -80, 58], [28, 4, 17], [28, 4, 17], 39, 56, 70),
      sky: true,
    };
  }
  // Clean plates for the slides and the guide.
  if (j === 10) return route('West-shared/detail', 0, 1, -30, -17, 32, 14, 8);
  if (j === 11) return route('West-shared', 0, 1, -52, -31, 26, 12, 8.4);
  if (j === 12) return route('East-copy/detail', 0, 1, -28, -39, 36, 12, 8);
  if (j === 13)
    return part('Core-after/detail', 0, 1, [33, 10.1, 14.6], [31, 10.1, 14.9], [32.25, 16.5, 13.4], 3.8);
  if (j === 14)
    return part(
      'Core-before/detail',
      0,
      1,
      [33, 10.1, 14.6],
      [31, 10.1, 14.9],
      [32.25, 16.5, 13.4],
      3.8,
    );
  if (j === 15)
    return {
      ...dolly('site', 0, 1, [99, -82, 57], [85, -101, 63], [30, 6, 14], [30, 6, 14], 36, 0, 0),
      sky: true,
    };
  if (j === 16) return route('East-shared/detail', 0, 1, 59, 101, 89, 14, 8);
}
const ink = '#102d3b',
  green = '#006655',
  muted = '#41616b',
  orange = '#b73b13',
  red = '#ac2747',
  blue = '#066690';
export function overlay(c, shot, j, t, timeline, project) {
  c.save();
  function txt(x, y, str, sz = 36, bold = 540, col = ink, align = 'left', font = 'Inter') {
    c.textAlign = align;
    c.fillStyle = col;
    c.font = bold + ' ' + sz + 'px ' + font;
    if (c.measureText(str).width > 1920 - x && align === 'left')
      throw new Error('Right overflow ' + str);
    c.fillText(str, x, y);
  }
  function line(points, stroke, weight = 3, dashed = false) {
    c.beginPath();
    c.moveTo(...points[0]);
    for (const p of points.slice(1)) c.lineTo(...p);
    if (dashed) c.setLineDash([11, 9]);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.lineWidth = weight;
    c.strokeStyle = stroke;
    c.stroke();
    c.setLineDash([]);
  }
  function disc(x, y, r, col) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }
  function shade(a, b, x, y, w, h, axis = 1) {
    const p = c.createLinearGradient(x, y, x + (axis ? 0 : w), y + (axis ? h : 0));
    p.addColorStop(0, a);
    p.addColorStop(1, b);
    c.fillStyle = p;
    c.fillRect(x, y, w, h);
  }
  const lightTitle = j <= 1 || j === 9;
  const panel = !lightTitle;
  const pace = timeline.slice(0, j).reduce((a, b) => a + b[0], 0) + t;
  const total = timeline.reduce((a, b) => a + b[0], 0);
  const [dur, , captions] = timeline[j];
  const [chapter, title] = [
    ['BayLab     /     A BIM coordination study', t < 7.1 ? 'One beam, two services' : 'South entrance'],
    ['01     /     Level 04', t < 4.74 ? 'Two bays in one corridor' : 'Looking east'],
    ['02     /     West bay', 'Two clashes in the straight run'],
    ['03     /     West bay', 'Lower both services'],
    ['04     /     Design search', 'Let each service move separately'],
    ['05     /     East bay', t < 5.86 ? 'Test the west route again' : 'Use one detail in both bays'],
    ['06     /     Two-bay comparison', 'What does another 40 mm buy?'],
    ['07     /     Quantity takeoff', t < 7.27 ? 'Price the extra pipe' : 'Check the duct area'],
    [
      '08     /     Wet and electrical shafts',
      t < 9.65 ? 'What did the beam check miss?' : 'Check the reserved openings',
    ],
    ['09     /     Construction planning', 'Shorter deliveries'],
  ][j];
  function header(a, b, white = false) {
    if (white) shade('rgba(9,35,50,.95)', 'rgba(9,35,50,0)', 0, 0, 1920, j === 0 || j === 9 ? 475 : 325);
    txt(77, 77, a, 28, 620, white ? '#95ebdd' : green);
    txt(73, 156, b, 58, 680, white ? 'white' : ink);
  }
  if (j === 9 && t >= 6.71)
    header(
      'BayLab     /     Practice exercise',
      t < 12.32 ? 'Start with Lesson 1' : 'What would you verify on site?',
      true,
    );
  else header(chapter, title, lightTitle);
  if (j === 0 && t < 7.1) {
    txt(79, 211, 'Synthetic model and sample rates', 31, 520, '#f4fafc');
  }
  if (j === 1 && t < 4.74) {
    for (let [x, name] of [
      [18, 'West bay'],
      [42, 'East bay'],
    ]) {
      let [sx, sy] = project([x, 12.5, 14.1]);
      const len = 230;
      line(
        [
          [sx, sy],
          [sx, sy - len],
        ],
        ink,
        6,
      );
      disc(sx, sy, 11, '#fff');
      disc(sx, sy, 7, '#007c70');
      c.fillStyle = ink;
      c.fillRect(sx - 88, sy - len - 43, 176, 53);
      txt(sx, sy - len - 6, name, 27, 640, 'white', 'center');
    }
  }
  function leader(xyz, x, y, name, col = ink, right = false) {
    const p = project(xyz),
      q = [x + (right ? -10 : 10), y - 10];
    line([p, [p[0], q[1]], q], col, 2.4);
    disc(...p, 6.3, 'white');
    disc(...p, 4.3, col);
    txt(x, y, name, 29, 650, col, right ? 'left' : 'right');
  }
  function label(x, y, s, sz = 27, color = ink) {
    c.font = '640 ' + sz + 'px Inter';
    const w = c.measureText(s).width + 31;
    c.fillStyle = 'rgba(248,251,251,.96)';
    c.fillRect(x - w / 2, y - sz - 6, w, sz + 18);
    txt(x, y, s, sz, 640, color, 'center');
  }
  function measure(a, b, width, value, colour) {
    const p = project(a),
      q = project(b);
    const dx = q[0] - p[0],
      dy = q[1] - p[1],
      r = Math.hypot(dx, dy);
    const px = -dy / r,
      py = dx / r;
    const left = [p[0] + px * width, p[1] + py * width],
      right = [q[0] + px * width, q[1] + py * width];
    line([p, left], colour, 2);
    line([q, right], colour, 2);
    line([left, right], colour, 3.2);
    for (let [u, v] of [left, right])
      line(
        [
          [u - 8, v + 8],
          [u + 8, v - 8],
        ],
        colour,
        3,
      );
    label((left[0] + right[0]) / 2, (left[1] + right[1]) / 2 + 11, value, 27, colour);
  }
  function axis(z, n, color = muted, x1 = 182, x2 = 1130) {
    const y = project([6, 1.5, z])[1];
    line(
      [
        [x1, y],
        [x2, y],
      ],
      color,
      2.6,
      true,
    );
    label(x1 + 14, y + 9, n, 26, color);
  }
  function note(rows) {
    const start = 1350;
    line(
      [
        [1301, 245],
        [1301, 830],
      ],
      '#a0b4ba',
      1.8,
    );
    let y = 286;
    for (const [key, body, color = ink, big = false] of rows) {
      if (!key) {
        y += 40;
        continue;
      }
      txt(start, y, key, 28, 520, muted);
      y += big ? 77 : 60;
      txt(start - 1, y, body, big ? 59 : 42, big ? 700 : 610, color);
      y += big ? 98 : 89;
    }
  }
  function sectionFrame() {
    const width = shot.ortho;
    const h = project([6, 1.5, 3.6])[1];
    const [left, right] = [project([6, 0, 3.6])[0], project([6, 3, 3.6])[0]];
    c.fillStyle = '#9cabb4';
    c.fillRect(Math.max(62, left), h - 26, Math.min(1240, right) - Math.max(62, left), 26);
    txt(651, h - 43, 'Slab underside   +3,600', 26, 610, muted, 'center');
  }
  if (shot.view.endsWith('/section')) sectionFrame();
  function highlight(beamMin, beamMax, soffit, ductLo, ductHi, pipeY) {
    const start = project([6, beamMin, 3.6]);
    const end = project([6, beamMax, soffit]);
    c.save();
    c.beginPath();
    c.rect(start[0], start[1], end[0] - start[0], end[1] - start[1]);
    c.clip();
    const p = project([6, ductLo, ductHi]),
      q = project([6, ductLo + 0.5, ductHi - 0.3]);
    const u = project([6, pipeY, 2.86]),
      r = project([6, pipeY + 0.08, 2.86])[0] - u[0];
    c.fillStyle = '#d73053';
    c.fillRect(...p, q[0] - p[0], q[1] - p[1]);
    disc(...u, r, '#d73053');
    c.restore();
  }
  if (j === 2) {
    if (t >= 3.38) {
      highlight(1.2, 1.8, 2.78, 1, 3.03, 1.73);
      axis(2.78, '+2,780', red);
      axis(3.03, '+3,030', blue);
      measure([6, 1, 3.03], [6, 1, 2.78], 78, '250', red);
      leader([6, 1.17, 2.76], 445, 815, 'Smoke duct', blue);
      leader([6, 1.73, 2.84], 850, 810, 'Fire pipe', orange, true);
    }
    note([
      ['Beam underside', '3,600 − 820 mm'],
      ['Duct top', '2,880 + 150 mm', blue],
      ['Pipe top', '2,860 + 80 mm', orange],
      ['Clashes with B-01', '2 services', red, true],
    ]);
  }
  if (j === 3) {
    if (t < 6.85)
      note([
        ['Both services', '390 mm down', blue],
        ['Required gap', '50 + 20 mm'],
        ['Smallest gap', '140 mm', green, true],
      ]);
    else {
      if (t < 9.58) {
        axis(2.34, '+2,340', red);
        measure([6, 1.3, 2.78], [6, 1.3, 2.64], 225, '140', green);
      } else measure([3.8, 1, 2.34], [3.8, 1, 0], -19, '2,340 mm', red);
      note([
        ['Headroom target', '2,400 mm'],
        ['Bottom of duct', '2,730 − 390 mm', blue],
        ['Headroom', '2,340 mm', red, true],
        ['Shortfall', '60 mm', red],
      ]);
    }
  }
  if (j === 4) {
    if (t < 5.82)
      note([
        ['Duct options', '123'],
        ['Pipe options', '171'],
        ['Combinations', '21,033', blue, true],
        ['Passing west routes', '4,620', green],
      ]);
    else if (t < 11) {
      axis(2.41, '+2,410', blue);
      measure([6, 1.5, 2.71], [6, 1.5, 2.78], 345, '70 mm', green);
      note([
        ['Duct drop', '320 mm', blue],
        ['Pipe shift', '220 mm', orange],
        ['Headroom', '2,410 mm', green],
        ['Lowest west cost', 'HK$17,763.68', green],
      ]);
    } else {
      measure([5.5, 1, 2.41], [5.5, 1, 0], -12, '2,410 mm', ink);
      note([
        ['Headroom', '2,410 mm'],
        ['Support allowance', '−20 mm'],
        ['Remaining height', '2,390 mm', red, true],
        ['Against the target', '10 mm short', red],
      ]);
    }
  }
  if (j === 5) {
    if (t < 5.86) {
      highlight(1.1, 1.9, 2.62, 1, 2.71, 1.95);
      axis(2.62, '+2,620', red);
      leader([6, 1.35, 2.65], 355, 820, 'Duct clash', red);
      leader([6, 1.88, 2.86], 999, 803, 'Pipe clash', red, true);
      note([
        ['Beam depth', '980 mm'],
        ['Beam width', '800 mm'],
        ['West detail here', '2 clashes', red, true],
      ]);
    } else if (t < 10.55)
      note([
        ['Shared route', 'Side shifts'],
        ['West headroom', '2,730 mm', green],
        ['East headroom', '2,620 mm', green],
      ]);
    else {
      leader([6, 0.73, 2.82], 237, 781, 'Duct', blue);
      leader([6, 2.09, 2.86], 1015, 775, 'Pipe', orange, true);
      note([
        ['Duct to the south', '520 mm', blue, true],
        ['Pipe to the north', '360 mm', orange, true],
        ['Smallest gap', '110 mm', green, true],
      ]);
    }
  }
  if (j === 6) {
    let g = t < 6.4,
      shift = g ? 320 : 360;
    if (t < 11.5) {
      measure(
        [6, 1.9, 2.86],
        [6, 1.9 + (g ? 0.07 : 0.11), 2.86],
        170,
        (g ? '70' : '110') + ' mm',
        green,
      );
      note([
        ['Duct side shift', '520 mm', blue],
        ['Pipe side shift', shift + ' mm', orange],
        ['Smallest gap', g ? '70 mm' : '110 mm', green, true],
        ['Two bays at sample rates', g ? 'HK$36,344.96' : 'HK$36,405.76'],
      ]);
    } else {
      for (const x of [2.6, 9.4]) {
        let p = project([x, 1.91, 2.86]);
        line([p, [p[0], p[1] - 108]], orange);
        disc(...p, 6, orange);
        label(p[0], p[1] - 120, '+40 mm', 28, orange);
      }
      note([
        ['Increase per leg', '40 mm', orange],
        ['Number of legs', '2 per bay × 2 bays'],
        ['Extra pipe length', '0.16 m', green, true],
      ]);
    }
  }
  if (j === 7) {
    if (t < 7.27)
      note([
        ['Extra pipe', '0.16 m', orange],
        ['Illustrative pipe rate', 'HK$380 / m'],
        ['Both bays together', 'HK$60.80', green, true],
      ]);
    else {
      measure([2.6, 0.73, 3.04], [9.4, 0.73, 3.04], 100, '6.80 m', blue);
      note([
        ['Duct section', '500 × 300 mm', blue],
        ['Perimeter', '2 × (0.50 + 0.30) m'],
        ['Sheet area', '10.88 m²', green, true],
        ['At HK$520 / m²', 'HK$5,657.60'],
      ]);
    }
  }
  if (j === 8) {
    if (t >= 4.07)
      for (let [x, z] of [
        [30.6, 2.47],
        [30.95, 2.5],
        [31.3, 2.57],
        [33.85, 2.9],
      ]) {
        const p = project([x, 16.5, z + 11.28]);
        const q = t < 9.65 ? red : green;
        c.strokeStyle = q;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(p[0], p[1], x > 33 ? 53 : 46, 0, TAU);
        c.stroke();
      }
    if (t < 9.65)
      note([
        ['Branches per floor', '3 pipes + 1 tray'],
        ['Levels', '8'],
        ['Solid intersections', '32', red, true],
      ]);
    else
      note([
        ['Reserved openings', '4 per floor'],
        ['Hard clashes here', '0', green, true],
        ['Next review', 'Sleeves and seals'],
      ]);
  }
  if (j === 9 && t < 6.71) {
    for (const [x, col, text] of [
      [54.3, '#8e3751', 'Far    67.7 m'],
      [25.5, '#005f58', 'Near    38.9 m'],
    ]) {
      const a = project([-5, -14.8, 0.01]),
        q = project([x, -14.8, 0.01]),
        p = project([x, -6.4, 0.01]);
      const d = x < 30 ? -5 : 5;
      line([[a[0], a[1] + d], [q[0], q[1] + d], p], 'white', 12);
      line([[a[0], a[1] + d], [q[0], q[1] + d], p], col, 7);
      disc(...p, 11, col);
      label(p[0], p[1] - 33, text, 30, col);
    }
  }
  if (j === 9 && t > 6.71 && t <= 12.31)
    txt(77, 211, 'Find the beam underside first. Then try a drop.', 30, 540, 'white');
  if (j === 9 && t > 12.31)
    txt(77, 212, 'Check the issued drawings and replace the sample rates.', 30, 520, 'white');
  shade('rgba(6,25,38,0)', 'rgba(6,25,38,.73)', 0, 854, 1920, 219);
  const cap = captions.find(([start, end]) => t >= start && t <= end);
  if (cap) {
    let rows = cap[2].split('\n');
    c.font = '530 40px Inter';
    const w = Math.max(...rows.map((r) => c.measureText(r).width)) + 74;
    if (w > 1830) throw Error('Long caption ' + cap[2]);
    const y = rows.length === 2 ? 951 : 987;
    c.fillStyle = 'rgba(7,29,41,.91)';
    c.fillRect(960 - w / 2, y - 49, w, rows.length * 54 + 18);
    rows.forEach((row, i) => txt(960, y + 54 * i, row, 40, 530, 'white', 'center'));
  }
  c.fillStyle = '#153442';
  c.fillRect(0, 1070, 1920, 10);
  c.fillStyle = '#24bdab';
  c.fillRect(0, 1070, (1920 * pace) / total, 10);
  c.restore();
}
