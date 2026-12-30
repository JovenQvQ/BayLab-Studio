import { key, flags, lessonProgress } from './progress.mjs';
import { review, east, explore, fixedCase } from './search.mjs';
import { study } from './core.mjs';
import { section, plan, price, fmt } from './draw.mjs';
const $ = (id) => document.getElementById(id);
const west = explore(review),
  low = west.picks.cost,
  wide = fixedCase.robust;
const chapters = [
  {
    title: 'Read the section',
    time: '3 min',
    p: review,
    id: 0,
    view: 'section',
    task: 'Look at the beam underside in Section. Check the two red service profiles.',
    ask: 'What is the elevation of the underside of beam B-01?',
    unit: 'mm',
    value: 2780,
    why: 'Measure heights from the finished floor, marked FFL ±0. The upper slab underside is 3,600 mm above the floor. The centre beam projects 820 mm below it.',
    hint: 'Subtract the beam depth from the elevation of the slab underside.',
    proof:
      '3,600 − 820 = 2,780 mm. The duct top is 2,880 + 150 = 3,030 mm, so it occupies 250 mm of the beam depth. The pipe top is 2,940 mm. Both intersect the beam.',
    take: 'A clear walking height alone cannot prove a route fits. The straight run leaves 2,730 mm below it and still has two conflicts.',
  },
  {
    title: 'Allow for a gap',
    time: '4 min',
    p: review,
    id: 1,
    view: 'section',
    task: 'Move Local drop until the gap and target both pass. Compare with Find minimum drop.',
    ask: 'What is the smallest common drop that passes?',
    unit: 'mm',
    value: 320,
    why: 'The starting duct top is 3,030 mm. B-01 ends at 2,780 mm. This case asks for a 50 mm gap plus 20 mm reserve. A second rule requires 20 mm between the two mitred turns.',
    hint: 'Compare the overlap plus required gap with the 300 mm duct height plus the 20 mm straight length. Keep the larger value.',
    proof:
      'The gap needs 3,030 − 2,780 + 50 + 20 = 320 mm. The two turns need 300 + 20 = 320 mm. The pipe also passes at that drop. Headroom is 2,730 − 320 = 2,410 mm.',
    take: 'A 390 mm drop clears the beam but leaves only 2,340 mm. Excessive movement can create a different failure.',
  },
  {
    title: 'Move each service',
    time: '4 min',
    p: review,
    id: 3,
    spec: [low.d, low.f],
    view: 'section',
    task: 'Set the pipe to Shift. Try 210 mm and check the failing pair, then increase it by one step.',
    ask: 'How far must the pipe shift to the right?',
    unit: 'mm',
    value: 220,
    why: 'The corridor midpoint is 1,500 mm from the left wall. The beam is 600 mm wide. The pipe starts at 1,730 mm and has an 80 mm radius. Keep its near edge 70 mm from the right face of the beam.',
    hint: 'Find the right beam face, add the required separation and the pipe radius, then subtract the original pipe centre.',
    proof:
      '1,500 + 300 + 70 + 80 − 1,730 = 220 mm. The minimum shift from bend spacing is 160 + 20 = 180 mm, so the beam controls. Dropping this pipe would require 230 mm.',
    take: 'The two services share endpoints with their own starting routes. Each can take its own path between those endpoints.',
  },
  {
    title: 'Price the route',
    time: '5 min',
    p: review,
    id: 3,
    spec: [low.d, low.f],
    view: 'plan',
    tab: 'cost',
    task: 'Open Quantities. Check the duct area and pipe length for the Independent row.',
    ask: 'What does the lowest-cost west route cost?',
    unit: 'HK$',
    value: low.cost,
    why: 'The duct drops 320 mm and returns. The pipe shifts 220 mm and returns. Both start with 12 m runs. Use the duct perimeter of 1.6 m. Sample rates are HK$520/m² and HK$380/m, plus four bends per service at HK$480 and HK$150 each.',
    hint: 'Convert offsets to metres. Add two offsets per run, multiply by the unit rates, then include the eight bend allowances.',
    proof:
      'Duct = 1.6 × 12.64 = 20.224 m², or HK$10,516.48. Pipe = 12.44 m, or HK$4,727.20. Bends = 4 × (480 + 150) = HK$2,520. Total = HK$17,763.68.',
    take: 'A quantity comparison is useful only when the price basis and scope stay the same. These teaching prices exclude supports, testing, insulation and labour outside the allowances.',
  },
  {
    title: 'Read the trade-off',
    time: '4 min',
    p: review,
    id: 3,
    spec: [low.d, low.f],
    view: 'design',
    task: 'Compare the lowest-cost and highest-headroom points. Look at the 20 mm allowance test.',
    ask: 'What premium buys another 320 mm of headroom?',
    unit: 'HK$',
    value: +(west.picks.height.cost - low.cost).toFixed(2),
    why: 'A design is dominated when another passing option costs no more and gives at least as much headroom, with one improvement. The frontier keeps only the distinct combinations for which this is impossible.',
    hint: 'The pipe is identical. Subtract the cost of a 320 mm drop from the cost of a 520 mm side shift for the duct.',
    proof:
      'HK$18,096.48 − HK$17,763.68 = HK$332.80. The longer route adds 0.40 m of duct length, or 0.64 m² of skin. At HK$520/m² this gives the same premium.',
    take: 'The cheapest option has only 10 mm of spare headroom. Reserving 20 mm below the services makes that option fail. The answer depends on the assumptions.',
  },
  {
    title: 'Test a second bay',
    time: '4 min',
    p: east,
    id: 3,
    spec: [low.d, low.f],
    view: 'section',
    task: 'Inspect the copied west route at the deeper east beam. Then search for a passing route.',
    ask: 'How large a pipe shift is needed in the east bay?',
    unit: 'mm',
    value: 320,
    why: 'The east beam is 800 mm wide and 980 mm deep. Endpoints and service sizes are unchanged. The west solution now causes two hard clashes.',
    hint: 'Repeat the near-edge calculation with half of the new beam width.',
    proof:
      '1,500 + 400 + 70 + 80 − 1,730 = 320 mm. A duct drop would require 3,030 − 2,620 + 70 = 480 mm and leave just 2,250 mm. Moving the duct sideways by 520 mm avoids this.',
    take: 'A repeated detail needs to pass at every intended location. Keep the failed transfer as evidence of why the solution changed.',
  },
  {
    title: 'Defend the decision',
    time: '5 min',
    p: east,
    id: 3,
    spec: [wide.d, wide.f],
    view: 'ifc',
    task: 'Open the shared east IFC. Find B-01 by name and inspect the pipe. Return to the lab to read the section.',
    ask: 'What is the two-bay premium for the larger-gap shared detail versus the cheapest shared detail?',
    unit: 'HK$',
    value: +(wide.cost - fixedCase.shared.cost).toFixed(2),
    why: 'The cheapest repeated detail costs HK$36,344.96 across both bays. The larger-gap alternative costs HK$36,405.76. The duct shifts 520 mm in either case. The pipe shift increases from 320 to 360 mm.',
    hint: 'Each extra 40 mm happens twice per bay. There are two bays, and pipe costs HK$380/m.',
    proof:
      'Two bays × two offsets × 0.04 m × HK$380/m = HK$60.80. The controlling gap rises from 70 to 110 mm. Relative to separate least-cost designs, the full premium is HK$469.60.',
    take: 'The worked example uses the larger-gap repeated detail. A team prioritising the lowest scope cost could defend the separate designs instead. Verify actual fittings, fire performance and access before any real use.',
  },
  {
    title: 'Catch a missed clash',
    time: '5 min',
    p: review,
    id: 3,
    spec: [wide.d, wide.f],
    view: 'shaft',
    task: 'Use Walls against pipes, ducts and trays. Compare Shaft walls · Before openings with Shaft walls · After openings. Select a pair to isolate it.',
    ask: 'If all four branches lack an opening on each of eight floors, how many conflicts does a beam-only check miss?',
    unit: 'pairs',
    value: 32,
    why: 'The beam study passed, but the wet and power riser walls were still solid. A wider check exposed intersections with the cold-water, hydrant, sprinkler and cable tray branches. Each is a separate pair.',
    hint: 'Count the four affected branches once per floor, even when three of them enter one wall.',
    proof:
      '4 pairs × 8 floors = 32. The before file contains the four Level 04 examples. Four reserved wall openings clear them. The whole-building check used the revised surfaces on every floor.',
    take: 'A screening result depends on the element classes you included. The browser checks shape bounds. The independent audit tests intersection volumes and lists intended same-system junctions separately. A geometric opening still needs sleeve and fire-stopping review.',
  },
];
function shaftSketch() {
  let svg =
    '<svg role="img" aria-label="Three pipes and a cable tray through shaft walls" viewBox="0 0 500 270" font-family="Inter, sans-serif" fill="#2a4752"><text x="32" y="34" font-size="15" font-weight="600">Wet riser</text><text x="360" y="34" font-size="15" font-weight="600">Power</text>';
  for (const [x, w] of [
    [25, 275],
    [350, 120],
  ])
    svg +=
      '<rect x="' + x + '" y="54" width="' + w + '" height="145" fill="#d4dfe6" stroke="#72868e"/>';
  for (const [i, x, y, d, col] of [
    [0, 70, 137, 14, '#3476ab'],
    [1, 160, 130, 35, '#e16a38'],
    [2, 250, 119, 20, '#ae416a'],
    [3, 410, 100, 46, '#a97823'],
  ]) {
    svg +=
      '<rect x="' +
      (x - d / 2 - 11) +
      '" y="' +
      (y - d / 2 - 11) +
      '" width="' +
      (d + 22) +
      '" height="' +
      (d + 22) +
      '" fill="#f5f8fa" stroke="#6c828d"/>';
    svg +=
      i === 3
        ? '<rect x="387" y="89" width="46" height="22" fill="' + col + '"/>'
        : '<circle cx="' + x + '" cy="' + y + '" r="' + d / 2 + '" fill="' + col + '"/>';
    svg +=
      '<text x="' +
      x +
      '" text-anchor="middle" y="230" font-size="13">' +
      ['Cold', 'Fire', 'Sprinkler', 'Tray'][i] +
      '</text>';
  }
  return svg + '</svg>';
}
// Accept the displayed units or a bare number. Verify the grouping before
// removing separators so, for instance, "3,20" cannot become 320 mm.
export function parsePrediction(raw, unit) {
  let value = raw.normalize('NFKC').trim();
  if (unit === 'HK$') {
    const currency = /^(?:HK\$|HKD|\$)\s*/i;
    value = currency.test(value) ? value.replace(currency, '') : value.replace(/\s*(?:HK\$|HKD)$/i, '');
  } else if (unit === 'mm') value = value.replace(/\s*mm$/i, '');
  else if (unit === 'pairs') value = value.replace(/\s*pairs?$/i, '');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)(?:\.\d+)?$/.test(value)) return null;
  const n = Number(value.replace(/[, ]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function makeCourse({ launch, confirmReset }) {
  const tracker = lessonProgress();
  let step = 0,
    progress = tracker.read(),
    values = {},
    revealed = {},
    trail = false;
  const completed = 'Completed. You can practise again.';
  function showProgress() {
    const n = progress.filter(Boolean).length;
    $('score').hidden = !n;
    $('score').textContent = n + '/8';
    if (!$('compactScore')) return;
    const count = n + ' / 8 complete';
    $('compactScore').textContent = ' · ' + count;
    document.querySelector('#steps h2').textContent = count;
    document.querySelector('#steps .meter i').style.width = (n / chapters.length) * 100 + '%';
    document.querySelectorAll('#steps [data-step]').forEach((b) => {
      const i = Number(b.dataset.step);
      b.querySelector('span').textContent = progress[i] ? '✓' : '0' + (i + 1);
    });
  }
  function syncProgress() {
    const next = tracker.read();
    if (next.every((v, i) => progress[i] === v)) return;
    progress = next;
    showProgress();
    // Updating the indicators must never recreate a form in use in another tab.
    const feedback = $('feedback');
    if (feedback && (!feedback.textContent || feedback.textContent === completed)) {
      feedback.textContent = progress[step] ? completed : '';
    }
  }
  window.addEventListener('storage', (ev) => {
    if (ev.key === null || ev.key === key || flags.includes(ev.key)) syncProgress();
  });
  window.addEventListener('focus', syncProgress);
  window.addEventListener('pageshow', syncProgress);
  function draw(focus = false) {
    progress = tracker.read();
    const c = chapters[step],
      s = study(c.p, c.id, c.spec);
    const dr = c.view === 'plan' ? plan : section;
    $('steps').innerHTML =
      '<h2></h2><div class="meter"><i></i></div>' +
      chapters
        .map(
          (v, i) =>
            '<button data-step="' +
            i +
            '" aria-pressed="' +
            (step === i) +
            '"><span></span><div>' +
            v.title +
            '<small>' +
            v.time +
            '</small></div></button>',
        )
        .join('') +
      '<p>This browser remembers completed exercises when storage is available. Use Export → Save study to keep model edits.</p>';
    $('lesson').innerHTML =
      '<div class="chapter">EXERCISE 0' +
      (step + 1) +
      ' / 08<span id="compactScore" class="compactScore"></span></div><h2 tabindex="-1" id="lessonTitle">' +
      c.title +
      '</h2><p>' +
      c.why +
      '</p><div class="demo"><button class="lessonFigure" type="button" aria-label="Enlarge lesson drawing">' +
      (c.view === 'shaft' ? shaftSketch() : dr(c.p, s).replaceAll('hatch', 'lessonHatch')) +
      '<span>Enlarge drawing ↗</span></button><div><h3>Try it</h3><p>' +
      c.task +
      '</p><button class="btn" id="try">Open ' +
      (['ifc', 'shaft'].includes(c.view) ? 'IFC' : c.view === 'design' ? 'search' : 'model') +
      ' ↗</button><small>Loads this exercise’s inputs. Save your current study first.</small></div></div><form id="answerForm"><label for="prediction">' +
      c.ask +
      ' (' +
      c.unit +
      ')</label><div class="flex"><input id="prediction" inputmode="decimal" autocomplete="off" aria-describedby="feedback" placeholder="' +
      c.unit +
      '"><button class="btn primary">Check answer</button><button type="button" class="link" id="hintButton">Hint</button></div><p id="feedback" role="status"></p></form><details id="proof"><summary>Show the worked answer</summary><p>' +
      c.proof +
      '</p><p><b>Why this matters</b></p><p>' +
      c.take +
      '</p></details><div class="flex navLesson"><button id="previous" class="plain" ' +
      (step === 0 ? 'disabled' : '') +
      '>← Previous</button><button class="btn" id="next">' +
      (step === 7 ? 'Review both bays' : 'Next exercise →') +
      '</button></div>';
    const input = $('prediction');
    input.value = values[step] || '';
    const details = $('proof'),
      active = step;
    details.open = !!revealed[active];
    details.ontoggle = () => {
      if (details.isConnected) revealed[active] = details.open;
    };
    showProgress();
    if (progress[step]) $('feedback').textContent = completed;
    $('hintButton').onclick = () => {
      $('feedback').textContent = c.hint;
    };
    $('answerForm').onsubmit = (e) => {
      e.preventDefault();
      const v = parsePrediction(input.value, c.unit);
      if (v === null) {
        $('feedback').textContent =
          'Enter a number in ' + c.unit + '. Use a point for decimals and commas only for thousands.';
        return;
      }
      const right = v === c.value;
      $('feedback').textContent = right
        ? 'Correct. The result is ' +
          (c.unit === 'HK$' ? price(c.value, 2) : fmt(c.value) + ' ' + c.unit) +
          '.'
        : 'Try again. ' + c.hint;
      if (right) {
        progress = tracker.complete(step);
        showProgress();
        $('proof').open = true;
        revealed[step] = true;
      }
    };
    input.oninput = () => {
      values[step] = input.value;
      $('feedback').textContent = '';
    };
    $('try').onclick = () => {
      trail = true;
      $('trailText').textContent = c.task;
      launch(c);
    };
    $('previous').onclick = () => {
      if (step > 0) {
        trail = false;
        step--;
        draw(true);
      }
    };
    $('next').onclick = () => {
      if (step < 7) {
        trail = false;
        step++;
        draw(true);
      } else {
        trail = true;
        $('trailText').textContent =
          'Review the two-bay comparison and explain which cost baseline you chose.';
        launch({ ...c, view: 'repeat' });
      }
    };
    document.querySelectorAll('[data-step]').forEach(
      (b) =>
        (b.onclick = () => {
          trail = false;
          step = +b.dataset.step;
          draw(true);
        }),
    );
    const strip = $('steps');
    if (strip.scrollWidth > strip.clientWidth) {
      const selected = strip.querySelector('[aria-pressed="true"]');
      const button = selected.getBoundingClientRect();
      const frame = strip.getBoundingClientRect();
      strip.scrollLeft += (button.left + button.right - frame.left - frame.right) / 2;
    }
    if (focus) $('lessonTitle').focus({ preventScroll: false });
  }
  $('restart').onclick = () =>
    confirmReset(() => {
      step = 0;
      values = {};
      revealed = {};
      progress = tracker.reset();
      trail = false;
      draw();
    });
  $('hideTrail').onclick = () => {
    trail = false;
    $('trail').hidden = true;
  };
  showProgress();
  return {
    draw,
    open(index) {
      step = index;
      trail = false;
    },
    active: () => trail,
  };
}
