import pairs from '../quantities/Shade-pairs.json';
import { shadeSection, shadeStudy, shadow, firstDepth } from './shade.mjs';
const $ = (id) => document.getElementById(id);
const num = (n, d = 0) =>
  n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const cost = (n) => 'HK$' + num(n, 2);
const pair = pairs.find((o) => o.window === '04-W-S02');
function draw() {
  const p = +$('depth').value,
    a = +$('angle').value;
  const r = shadow(pair, p, a),
    tot = shadeStudy(pairs, p, a);
  $('depthOut').value = num(p) + ' mm';
  $('angleOut').value = a + '°';
  $('cut').innerHTML = shadeSection(pair, p, a);
  $('fraction').textContent = num(r.percentage, 1) + '%';
  $('total').textContent = num(tot.area, 2) + ' m²';
  $('delta').textContent = (tot.gain > 0 ? '+' : tot.gain < 0 ? '−' : '') + cost(Math.abs(tot.gain));
  $('tally').textContent = cost(tot.cost) + ' at the sample rate of HK$820/m²';
  $('status').textContent = p === pair.projection ? 'Modelled projection' : 'Study variation';
  $('status').className = p === pair.projection ? '' : 'var';
  $('trials').replaceChildren();
  for (const v of [...new Set([0, 600, 800, 900, 1000, p])].sort((i, j) => i - j)) {
    const x = shadow(pair, v, a),
      sum = shadeStudy(pairs, v, a);
    const tr = document.createElement('tr');
    if (v === p) tr.className = 'picked';
    for (const data of [num(v) + ' mm', num(x.percentage, 1) + '%', num(x.area, 3), cost(sum.cost)]) {
      const td = document.createElement('td');
      td.textContent = data;
      tr.append(td);
    }
    $('trials').append(tr);
  }
  $('eq').textContent = '(' + num(p) + ' + 73) × tan(' + a + '°) − 60 = ' + num(r.tip, 1) + ' mm';
  $('control').textContent =
    'The opening head shades ' +
    num(r.head, 1) +
    ' mm. ' +
    (r.tipControls ? 'The overhang casts the deeper shadow.' : 'The opening head controls.') +
    ' The glass height limits the result to 1,800 mm.';
  $('area').textContent =
    '3.90 × ' +
    num(p / 1000, 2) +
    ' = ' +
    num(r.area, 3) +
    ' m², or ' +
    cost(r.cost) +
    ' for this overhang.';
  const min = firstDepth(pair, a, 50);
  $('check').textContent =
    a !== 45
      ? 'Reset the angle to 45° to check the exercise.'
      : p < min
        ? 'Below half. Try a deeper projection.'
        : p > min
          ? 'Half is shaded. Can you make the overhang shorter?'
          : 'Correct. One 50 mm step less would shade only ' +
            num(shadow(pair, p - 50, a).percentage, 1) +
            '%.';
  $('check').className = p === min && a === 45 ? 'success' : '';
  $('depth').setAttribute('aria-valuetext', num(p) + ' mm');
  $('angle').setAttribute('aria-valuetext', a + ' degrees');
}
$('depth').oninput = $('angle').oninput = draw;
$('reset').onclick = () => {
  $('depth').value = 800;
  $('angle').value = 45;
  draw();
};
$('print').onclick = () => window.print();
draw();
