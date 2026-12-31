import {
  all,
  fields,
  labels,
  fitOffset,
  validate,
  study,
  requiredGap,
  offsetLabel,
  offsets,
} from './core.mjs';
import { challenge, sameBrief, assess, record } from './challenge.mjs';
import { explore, review, scenarios, nameOf } from './search.mjs';
import { section, plan, fmt, price, cutInfo, sectionClashes } from './draw.mjs';
import { makeViewer } from './scene.mjs';
import { makeInspector } from './inspect.mjs';
import { revitModel } from './revit.mjs';
import { saveState, readState, exportModel, studyCsv, checkCsv, searchCsv } from './exchange.mjs';
import { makeDesign } from './design.mjs';
import { makeNearby, nearby } from './nearby.mjs';
import mains from '../quantities/Parallel-services.json';
import { makeCourse } from './lessons.mjs';
import {
  createElement,
  ChartScatter,
  BookOpen,
  FolderOpen,
  SlidersHorizontal,
  Download,
  ChevronDown,
  Box,
  SquareSplitVertical,
  Columns2,
  Table,
  ClipboardCheck,
  Printer,
  Save,
  Layers,
  RotateCcw,
  Info,
  Eye,
  Focus,
  Maximize,
  ScanLine,
  Lightbulb,
  ArrowUpRight,
  X,
} from 'lucide';
const icons = {
  scatter: ChartScatter,
  book: BookOpen,
  folder: FolderOpen,
  sliders: SlidersHorizontal,
  download: Download,
  down: ChevronDown,
  box: Box,
  section: SquareSplitVertical,
  plan: Columns2,
  table: Table,
  checks: ClipboardCheck,
  print: Printer,
  save: Save,
  layers: Layers,
  reset: RotateCcw,
  help: Info,
  eye: Eye,
  focus: Focus,
  expand: Maximize,
  scan: ScanLine,
  light: Lightbulb,
  arrow: ArrowUpRight,
  close: X,
};
const $ = (id) => document.getElementById(id),
  each = (query, fn) => document.querySelectorAll(query).forEach(fn);
each('[data-i]', (el) => {
  let i = el.dataset.i,
    icon = createElement(icons[i]),
    size =
      i === 'down'
        ? 13
        : ['layers', 'section', 'plan', 'box', 'arrow'].includes(i)
          ? 15
          : i === 'help'
            ? 18
            : 17;
  icon.setAttribute('width', size);
  icon.setAttribute('height', size);
  icon.setAttribute('stroke-width', 1.8);
  icon.setAttribute('aria-hidden', 'true');
  el.replaceWith(icon);
});

let p = { ...review },
  idx = 3,
  mode = '3d',
  tab = 'overview',
  results = [],
  viewer = null,
  ghosted = true,
  timer,
  cut = 2;
let scan = explore(p),
  signature = JSON.stringify(p),
  spec = [scan.picks.cost.d, scan.picks.cost.f],
  page = 'lab';
const key = ['0', 'A', 'B', 'C'],
  seq = (i) => key[i] + ' · ' + labels[i];
const notify = (t) => {
  clearTimeout(timer);
  $('toast').textContent = t;
  $('toast').hidden = false;
  timer = setTimeout(() => ($('toast').hidden = true), 5000);
};
const state = (s) =>
  '<span class="status ' + (s.fit ? 'ok' : s.clashes ? 'bad' : 'warn') + '">' + s.status + '</span>';

const gapText = (v) =>
  v < 0 ? 'Overlap' : v === 0 ? 'Contact' : Number.isInteger(v) ? fmt(v) : fmt(v, 2);
const button = (s, small = false) =>
  '<button data-select="' +
  s.idx +
  '" aria-pressed="' +
  (idx === s.idx) +
  '" class="' +
  (small ? '' : 'route') +
  '"><span class="' +
  (small ? 'table-badge' : 'badge') +
  '">' +
  key[s.idx] +
  '</span>' +
  (small
    ? labels[s.idx]
    : '<span><strong>' +
      labels[s.idx] +
      '</strong><small>' +
      fmt(s.headroom) +
      ' mm clear</small></span>' +
      state(s)) +
  '</button>';
const tableHead = (labels) =>
  '<thead><tr>' + labels.map((h) => '<th scope="col">' + h + '</th>').join('') + '</tr></thead>';
const td = (x, err) => '<td' + (err ? ' class="danger"' : '') + '>' + x + '</td>';

const rowHeading = (s, print) => (print ? seq(s.idx) : button(s, true));
function routeTable(which, print = false) {
  if (which === 'check') {
    const s = results[idx];
    return (
      tableHead(['Selected pair', 'Separation (mm)', 'Required (mm)', 'Finding']) +
      '<tbody>' +
      s.ranges
        .map(
          (d) =>
            '<tr>' +
            td(d.x + '  /  ' + d.y) +
            td(gapText(d.d), d.d < s.required) +
            td(s.required) +
            td(d.issue, d.issue !== 'Clear') +
            '</tr>',
        )
        .join('') +
      '<tr>' +
      td('Straight between bends') +
      td(Number.isFinite(s.straight) ? s.straight : 'N/A', s.straight < p.spool) +
      td(p.spool) +
      td(s.straight < p.spool ? 'Bends tight' : 'Clear', s.straight < p.spool) +
      '</tr><tr>' +
      td('Floor / ' + s.control.join(' + ')) +
      td(fmt(s.headroom)) +
      td(fmt(p.target)) +
      td(s.headroom < p.target ? 'Too low' : 'Clear', s.headroom < p.target) +
      '</tr></tbody>'
    );
  }
  let qty = which === 'cost';
  let header = qty
    ? ['Route', 'Duct (m²)', 'Pipe (m)', 'Duct bends', 'Pipe bends', 'Scope cost (HK$)']
    : ['Route', 'Clashes', 'Min. gap (mm)', 'Headroom (mm)', 'Scope cost (HK$)', 'Status'];
  return (
    tableHead(header) +
    '<tbody>' +
    results
      .map((s) => {
        const cells = qty
          ? td(fmt(s.area, Math.round(s.area * 10000) % 10 ? 4 : 3)) +
            td(fmt(s.pipe, 2)) +
            td(s.bends[0]) +
            td(s.bends[1]) +
            td(fmt(s.cost, 2))
          : td(s.clashes, s.clashes) +
            td(gapText(s.gap), s.gap < s.required) +
            td(fmt(s.headroom), s.headroom < p.target) +
            td(fmt(s.cost, 2)) +
            td(state(s));
        return (
          '<tr data-row="' +
          s.idx +
          '" class="' +
          (s.idx === idx ? 'active' : '') +
          '">' +
          td(rowHeading(s, print)) +
          cells +
          '</tr>'
        );
      })
      .join('') +
    '</tbody>'
  );
}

function insight() {
  const s = results[idx],
    fail = s.issues[0],
    best = scan.picks.cost;
  let warning = fail
    ? '<strong>' +
      fail.x +
      ' / ' +
      fail.y +
      '</strong> ' +
      (fail.issue === 'Clash'
        ? 'overlap.'
        : fail.issue === 'Contact'
          ? 'touch.'
          : 'have only ' + gapText(fail.d) + ' mm of the required ' + s.required + ' mm separation.') +
      ' '
    : s.straight < p.spool
      ? 'The straight between turns is ' + (p.spool - s.straight) + ' mm too short. '
      : s.headroom < p.target
        ? 'This route falls ' + fmt(p.target - s.headroom) + ' mm short of the headroom target. '
        : '';
  if (!best)
    return (
      warning +
      '<strong>No route fits these limits.</strong> Review Checks or use Design search to inspect the first failed checks.'
    );
  const route =
    '<strong>' +
    labels[s.idx] +
    '</strong> · Duct ' +
    offsetLabel(s.spec[0]) +
    ' · Pipe ' +
    offsetLabel(s.spec[1]) +
    '. ';
  if (!s.fit)
    return (
      warning +
      'The lowest-cost passing layout costs ' +
      price(best.cost, 2) +
      ' with ' +
      fmt(best.headroom) +
      ' mm clear.'
    );
  if (s.cost === best.cost) {
    const high = scan.picks.height;
    return (
      route +
      (high.headroom > s.headroom
        ? 'An extra ' +
          price(high.cost - s.cost, 2) +
          ' buys ' +
          fmt(high.headroom - s.headroom) +
          ' mm more headroom.'
        : 'Lowest cost and most headroom in the search.')
    );
  }
  return (
    route +
    'This layout costs ' +
    price(s.cost - best.cost, 2) +
    ' more than the cheapest passing route.' +
    (s.headroom > best.headroom
      ? ' It gives ' + fmt(s.headroom - best.headroom) + ' mm more headroom.'
      : '')
  );
}
function table() {
  each('[data-tab]', (b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
  let old = document.activeElement?.dataset?.select,
    focus = $('results').contains(document.activeElement);
  $('results').innerHTML = routeTable(tab);
  if (focus && old != null)
    $('results')
      .querySelector('[data-select="' + old + '"]')
      ?.focus({ preventScroll: true });
  const s = results[idx];
  $('summary').innerHTML =
    tab === 'cost'
      ? '<strong>' +
        labels[idx] +
        '</strong> · Duct ' +
        price(s.items[0], 2) +
        ' + pipe ' +
        price(s.items[1], 2) +
        ' + bends ' +
        price(s.items[2] + s.items[3], 2) +
        ' = ' +
        price(s.cost, 2) +
        '. ' +
        (!s.fit
          ? 'This route fails a check and is excluded from cost ranking.'
          : 'Modelled scope only.')
      : tab === 'check'
        ? '<strong>' +
          labels[idx] +
          '</strong> · B-01 is the centre beam. B-02 and B-03 are cross-beams. F-04 is the floor and F-05 is the upper slab. Required separation = ' +
          p.gap +
          ' + ' +
          p.reserve +
          ' = ' +
          s.required +
          ' mm.'
        : insight();
  const wider = nearby(p, s, mains);
  if (s.fit && wider && (wider.hits || wider.short)) {
    const btn = document.createElement('button');
    btn.className = 'link scopeWarning';
    btn.textContent = 'Nearby services · ' + wider.status + ' in this route ↓';
    btn.onclick = () => contextCheck.showSelected();
    $('summary').append(btn);
  }
}

function view(refresh = true) {
  const s = results[idx],
    is3 = mode === '3d';
  $('space').hidden = !is3;
  $('vector').hidden = is3;
  if (is3) {
    try {
      if (!viewer) viewer = makeViewer($('space'), $('tip'));
      if (!viewer) throw Error('WebGL 2 unavailable');
      viewer.set(p, s);
      viewer.resize();
    } catch (e) {
      console.warn(e.message);
      mode = 'section';
      document.querySelector('[data-v="3d"]').disabled = true;
      notify('3D needs WebGL 2. The section, plan and exports are still available.');
      return view();
    }
  } else $('vector').innerHTML = (mode === 'section' ? section : plan)(p, s, cut);
  $('stations').hidden = is3;
  each('[data-cut]', (b) => b.setAttribute('aria-pressed', String(+b.dataset.cut === cut)));
  const here = cutInfo(p, s, cut),
    title = 'Cut at ' + here.label + ' · ' + fmt(here.x) + ' mm';
  $('viewguide').textContent = is3
    ? 'Drag to orbit  ·  Scroll to zoom  ·  Hover to inspect'
    : mode === 'plan'
      ? title + ' · Select a station above'
      : title + ' · Metrics below cover the whole bay';
  $('fit').hidden = !is3;
  $('ghost').hidden = !is3;
  each('[data-v]', (v) => v.setAttribute('aria-pressed', String(v.dataset.v === mode)));
  $('clashLegend').hidden = mode === 'plan' || (is3 ? !s.clashes : !sectionClashes(p, s, cut).size);
}
function slider(el, k) {
  const rec = fields[k],
    lo = k === 'drop' ? Math.max(p.ductH, p.pipeD) : k === 'shift' ? p.ductW : rec[2],
    hi = rec[3];
  const control = $(el);
  control.min = lo;
  control.max = hi;
  control.step = rec[4];
  control.value = p[k];
  control.style.setProperty('--stop', ((p[k] - lo) / (hi - lo)) * 100 + '%');
  control.setAttribute('aria-valuetext', fmt(p[k]) + ' mm');
  $(el + 'Val').value = fmt(p[k]) + ' mm';
}

const modal = $('dialog');
function dialog(name, body) {
  $('dialogTitle').textContent = name;
  $('dialogBody').innerHTML = body;
  modal.setAttribute('aria-labelledby', 'dialogTitle');
  modal.showModal();
  modal.scrollTop = 0;
}
$('close').onclick = () => modal.close();
modal.addEventListener('click', (ev) => {
  if (ev.target === modal) {
    const r = modal.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)
      modal.close();
  }
});

$('edit').onclick = () => {
  let form =
    '<form id="inputs"><p>Adjust this synthetic bay for testing. Dimensions are in mm. Rates are illustrative HKD amounts. Reserve adds to the gap. The zone below services reduces headroom. Bend spacing is measured between the two mitred turns.</p>';
  for (let [title, keys] of [
    ['Limits and offsets', ['target', 'gap', 'reserve', 'under', 'spool', 'drop', 'shift']],
    ['Structure', ['length', 'width', 'slab', 'cross', 'depth', 'spine']],
    ['Services', ['ductW', 'ductH', 'ductZ', 'pipeD', 'pipeZ']],
    ['Sample rates (HKD)', ['ductRate', 'pipeRate', 'ductBend', 'pipeBend']],
  ]) {
    form +=
      '<h3>' +
      title +
      '</h3><div class="fieldgrid">' +
      keys
        .map((k) => {
          const [label, , lo, hi, step] = fields[k];
          return (
            '<label>' +
            label +
            '<input required type="number" name="' +
            k +
            '" min="' +
            lo +
            '" max="' +
            hi +
            '" step="' +
            step +
            '" title="' +
            lo +
            ' to ' +
            hi +
            ', step ' +
            step +
            '" value="' +
            p[k] +
            '"></label>'
          );
        })
        .join('') +
      '</div>';
  }
  form +=
    '<div class="form-actions"><div role="alert" id="err"></div><button type="button" class="btn" id="cancel">Cancel</button><button class="btn primary" type="submit">Apply inputs</button></div></form>';
  dialog('Inputs & rates', form);
  $('cancel').onclick = () => modal.close();
  $('inputs').onsubmit = (e) => {
    e.preventDefault();
    try {
      p = validate(
        Object.fromEntries(Array.from(new FormData(e.currentTarget), ([k, v]) => [k, Number(v)])),
      );
    } catch (err) {
      $('err').textContent = err.message;
      return;
    }
    modal.close();
    draw();
    notify('Study updated.');
  };
};
function save(content, type, name) {
  const link = document.createElement('a'),
    url = URL.createObjectURL(new Blob([content], { type }));
  link.download = 'BayLab-' + name;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
const notes =
  '<h3>What “Fits” covers</h3><p>The search covers two services in the bay. Use Nearby services below the comparison for six additional pairs in the original west and east geometry. The test uses nominal profiles from the building IFC and leaves the building unchanged. Other services, branches and supports require separate review.</p><p>One pair counts once. Negative separation is a clash. Contact, a gap below the minimum or a missing reserve also fails. The gap test covers both services, beams, slabs and side limits. Headroom is the minimum of the beam soffits and the service undersides after deducting any reserved zone below the services.</p><h3>Reading the geometry</h3><p>The centre beam runs from 30% to 70% of the bay. Its cross-beams extend 400 mm outwards. Turns begin 1 m outside the inner faces. Duct and pipe centres start 250 mm left and 230 mm right of the axis. The upper slab is hidden in 3D. Section A can move between five stations. Use Checks for the whole bay.</p><h3>Design search</h3><p>Each service can stay straight, move down or move sideways away from the beam. The search tests offsets in 10 mm steps from one relevant profile dimension through 900 mm down or 1,100 mm sideways. Required straight length is checked after deducting one profile dimension. Every duct choice is paired with every pipe choice. The failure table counts the first failure only.</p><p>Passing pairs are ranked by cost, then headroom, then gap. The two other priorities maximise headroom or gap, breaking ties by price. Each green point is a distinct cost and headroom combination with no alternative as good on both and better on at least one. The graph combines overlapping points. Export the CSV for the full list.</p><h3>Quantities and assumptions</h3><p>Duct area equals perimeter × centreline length. Pipe uses centreline length. Both use metres. A detour adds four bend allowances. Rates are invented HKD inputs. Clearance checks use rectangular duct legs and a radial pipe envelope. The displayed and exported solids have mitred joints with a 32-sided faceted pipe at turns.</p><p>Check insulation, supports, real fittings, maintenance, flow, fire safety and local code separately. The example assumes a 50 mm gap, 20 mm extra reserve, 20 mm straight between bends and 2,400 mm headroom. These are teaching inputs. No sign-off is implied.</p>';
const showMethod = () => dialog('Calculation notes', '<div class="copy">' + notes + '</div>');
$('method').onclick = showMethod;
$('help').onclick = () => {
  dialog(
    'Explore BayLab',
    '<div class="copy"><p>Start with <b>Straight run</b> and <b>Section</b> to see both services hitting beam B-01. Adjust a shared drop or shift, then try the two independent controls.</p><p><b>Design search</b> compares every permitted pair. <b>IFC viewer</b> opens the sample models and your own IFC files. <b>Lessons</b> gives eight guided exercises.</p><p>Drag to orbit, right-drag to pan, scroll to zoom. In the coordination view, focus the canvas and use the arrow keys, +, − or Home. Use <b>Export → Save study</b> before switching cases. Model changes stay in memory until the page closes.</p><button class="btn primary" id="beginCourse">Start lessons</button>' +
      '<h3>Transfer a bay to Revit</h3><p><b>Export → Revit 2026</b> writes the selected route as a .revit.json file. Use <b>BayLab - Build model</b> in a new Revit project. The <a href="https://jovenqvq.github.io/BayLab-Studio/#revit" target="_blank" rel="noopener">Revit kit and guide ↗</a> are available online. In the complete offline project, see the downloads folder.</p>' +
      notes +
      '</div>',
  );
  $('beginCourse').onclick = () => {
    modal.close();
    go('learn');
  };
};
function confirmDialog(title, body, yes, handler) {
  dialog(
    title,
    '<p>' +
      body +
      '</p><div class="form-actions"><button id="cancel" class="btn">Cancel</button><button class="btn primary" id="reset">' +
      yes +
      '</button></div>',
  );
  $('cancel').onclick = () => modal.close();
  $('reset').onclick = () => {
    modal.close();
    handler();
  };
}
const contextCheck = makeNearby(mains, save, (tag) => inspector.sample('floor', { tag }));
function enlargeGraphic(source) {
  dialog(
    'Drawing detail',
    '<div class="detailZoom" tabindex="0"></div><p class="zoomTip">Scroll across the drawing to inspect each label.</p>',
  );
  const target = $('dialogBody').querySelector('.detailZoom');
  const drawing = source.cloneNode(true);
  const hatch = drawing.querySelector('pattern');
  if (hatch) {
    drawing
      .querySelectorAll('[fill="url(#' + hatch.id + ')"]')
      .forEach((el) => el.setAttribute('fill', 'url(#zoomHatch)'));
    hatch.id = 'zoomHatch';
  }
  target.append(drawing);
  target.scrollLeft = (target.scrollWidth - target.clientWidth) / 2;
  target.nextElementSibling.hidden = target.scrollWidth <= target.clientWidth;
  target.focus({ preventScroll: true });
}
for (const id of ['extraDrawing', 'vector'])
  $(id).onclick = () => enlargeGraphic($(id).querySelector('svg'));
$('lesson').addEventListener('click', (e) => {
  const btn = e.target.closest('.lessonFigure');
  if (btn) enlargeGraphic(btn.querySelector('svg'));
});
const design = makeDesign({
  editLimit(k, v) {
    p[k] = v;
    draw();
  },
  choose(c) {
    load(p, 3, [c.d, c.f], mode);
  },
  load,
  showMethod,
});
const inspector = makeInspector({
  notify,
  open() {
    go('inspect', false);
  },
  adopt(state, beam) {
    if (state) {
      drafts.clear();
      load(state.p, state.s.idx, state.independent, '3d');
      notify('Editable study restored from IFC. Check the inputs before use.');
      return;
    }
    confirmDialog(
      'Use this beam size?',
      'Use its world-aligned width and depth rounded to 10 mm. Check that the beam is horizontal, rectangular and parallel to an axis. All other dimensions stay in your sample bay.',
      'Use size',
      () => {
        load({ ...p, ...beam }, 0, null, 'section');
        notify('Sample updated with the beam dimensions only.');
      },
    );
  },
  save,
});
const course = makeCourse({
  launch(c) {
    if (c.view === 'ifc') {
      load(c.p, c.id, c.spec, 'section');
      return inspector.sample('East-shared');
    }
    if (c.view === 'shaft') return inspector.sample('core-before');
    load(c.p, c.id, c.spec, c.view === 'design' || c.view === 'repeat' ? 'section' : c.view, c.tab);
    if (c.view === 'design' || c.view === 'repeat') go('design');
    if (c.view === 'repeat') $('reuse').scrollIntoView({ block: 'center' });
  },
  confirmReset(done) {
    confirmDialog(
      'Clear lesson progress?',
      'This only resets your exercise answers on this device.',
      'Clear progress',
      done,
    );
  },
});
function go(next, auto = true) {
  page = next;
  each('[data-page]', (b) => {
    if (b.dataset.page === page) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  for (const name of ['lab', 'design', 'inspect', 'learn']) $(name).hidden = page !== name;
  $('studyTop').hidden = page === 'inspect' || page === 'learn';
  $('trail').hidden = !course.active() || page === 'learn';
  $('edit').hidden = $('export').parentElement.hidden = $('studyTop').hidden;
  if (page === 'lab' || page === 'design') draw();
  if (page === 'inspect' && auto) inspector.show();
  if (page === 'learn') course.draw();
  window.scrollTo({ top: 0, behavior: 'instant' });
}
each('[data-page]', (b) => (b.onclick = () => go(b.dataset.page)));
$('backToLesson').onclick = () => go('learn');
function load(inputs, id = 3, pair = null, display = '3d', content = 'overview', station = 2) {
  const values = validate(inputs);
  const fresh = explore(values);
  p = values;
  scan = fresh;
  signature = JSON.stringify(p);
  const low = fresh.picks.cost;
  idx = id;
  spec = pair ? offsets(p, 3, pair) : low ? [low.d, low.f] : [p.shift, p.shift];
  mode = display === '3d' && document.querySelector('[data-v="3d"]').disabled ? 'section' : display;
  tab = content || 'overview';
  cut = station;
  if (!ghosted) {
    ghosted = true;
    viewer?.ghost(true);
    $('ghost').setAttribute('aria-pressed', 'true');
  }
  go('lab');
  viewer?.fit();
}
$('switchBay').onclick = () => {
  dialog(
    'Practice bays',
    '<p>Choose a case to load its starting values. Save your own changes first with Export → Save study.</p><div class="presets">' +
      scenarios
        .map(
          ({ name, note }, i) =>
            '<button data-preset="' +
            i +
            '"><strong>' +
            name +
            '</strong><small>' +
            note +
            '</small></button>',
        )
        .join('') +
      '</div>',
  );
  each(
    '[data-preset]',
    (b) =>
      (b.onclick = () => {
        modal.close();
        const next = scenarios[+b.dataset.preset].p;
        next === challenge ? beginChallenge() : load(next);
      }),
  );
};
$('bayTitle').onclick = () => $('switchBay').click();
$('restore').onclick = () =>
  confirmDialog(
    'Reset the study?',
    'Restore the west practice bay with its lowest-cost route. Save your edits first if needed.',
    'Reset sample',
    () => load(review),
  );
function beginChallenge() {
  $('hideTrail').click();
  $('verdict').hidden = true;
  load(challenge, 3, [620, 620], 'section');
}
$('openChallenge').onclick = beginChallenge;
// A justification belongs to one pair of offsets in the fixed practice brief.
const drafts = new Map();
const revision = (s) => s.spec.join(',');
$('rationale').oninput = () => drafts.set(revision(results[idx]), $('rationale').value);
$('reviewRoute').onclick = () => {
  $('rationale').value = drafts.get(revision(results[idx])) || '';
  const result = assess(p, results[idx]);
  $('verdict').hidden = false;
  $('critique').classList.toggle('pass', result.success);
  $('critique').textContent = (result.success ? 'Pass. ' : 'Revise. ') + result.reason;
};
$('memo').onclick = () =>
  save(
    record(p, results[idx], $('rationale').value),
    'text/plain;charset=utf-8',
    'practice-review.txt',
  );
function customControls() {
  for (const [i, prefix] of ['d', 'p'].entries()) {
    const sign = Math.sign(spec[i]),
      mag = Math.abs(spec[i]);
    const input = $(prefix + 'Offset');
    $(prefix + 'Mode').value = sign;
    const min = i ? p.pipeD : sign === 1 ? p.ductW : p.ductH,
      max = sign === 1 ? 1100 : 900;
    input.disabled = !sign;
    input.min = sign ? min : 0;
    input.max = max;
    input.step = 10;
    input.value = mag;
    input.style.setProperty('--stop', ((mag - input.min) / (max - input.min)) * 100 + '%');
    $(prefix + 'Label').value = fmt(mag) + ' mm';
    input.setAttribute('aria-valuetext', offsetLabel(spec[i]));
  }
}
function draw() {
  const newSignature = JSON.stringify(p);
  if (signature !== newSignature) {
    signature = newSignature;
    scan = explore(p);
  }
  try {
    offsets(p, 3, spec);
  } catch {
    const low = scan.picks.cost;
    spec = low ? [low.d, low.f] : [p.shift, p.shift];
    notify('Independent dimensions no longer fit the input range. The route was reset.');
  }
  results = [...all(p), study(p, 3, spec)];
  const s = results[idx];
  $('assignment').hidden = !sameBrief(p);
  $('verdict').hidden = true;
  $('bayTitle').textContent = sameBrief(p) ? 'Practice challenge' : nameOf(p);
  $('extent').textContent =
    +(p.length / 1000).toFixed(2) + ' × ' + +(p.width / 1000).toFixed(2) + ' m bay';
  $('ifcLabel').textContent = 'IFC4 · ' + labels[idx];
  if (page === 'design') {
    design.draw(p, scan);
    return;
  }
  const focused = $('routes').contains(document.activeElement);
  $('routes').innerHTML = results.map((v) => button(v)).join('');
  if (focused) $('routes').children[idx].focus({ preventScroll: true });
  $('fitCount').textContent = fmt(scan.candidates.length) + ' fits';
  $('individual').hidden = idx !== 3;
  $('commonControl').hidden = idx === 3;
  if (idx === 3) customControls();
  else {
    const k = ['depth', 'drop', 'shift'][idx];
    $('offsetLabel').textContent = fields[k][0];
    slider('offset', k);
  }
  slider('target', 'target');
  $('optimize').lastElementChild.textContent = [
    'Find lowest cost',
    'Find minimum drop',
    'Find minimum shift',
    'Find lowest cost',
  ][idx];
  $('fitnote').hidden = true;
  $('metrics').innerHTML = [
    ['Clear height', fmt(s.headroom) + ' mm', s.headroom < p.target],
    ['Smallest gap', s.gap <= 0 ? gapText(s.gap) : gapText(s.gap) + ' mm', s.gap < s.required],
    ['Scope cost', price(s.cost, 2), false],
  ]
    .map(
      ([k, v, e]) =>
        '<div><span>' +
        k +
        '</span><strong class="' +
        (e ? 'danger' : '') +
        '">' +
        v +
        '</strong></div>',
    )
    .join('');
  table();
  view();
  contextCheck.update(p, s, scan);
}
for (const [i, prefix] of ['d', 'p'].entries()) {
  $(prefix + 'Mode').onchange = (e) => {
    const sign = +e.target.value,
      min = i ? p.pipeD : sign === 1 ? p.ductW : p.ductH;
    spec[i] = sign * Math.min(sign === 1 ? 1100 : 900, Math.max(min, Math.abs(spec[i])));
    draw();
  };
  $(prefix + 'Offset').oninput = (e) => {
    spec[i] = Math.sign(spec[i]) * Number(e.target.value);
    draw();
  };
}
$('routes').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) {
    idx = +b.dataset.select;
    draw();
  }
};
$('results').onclick = (e) => {
  const r = e.target.closest('[data-row]');
  if (r) {
    idx = +r.dataset.row;
    draw();
  }
};
each(
  '[data-tab]',
  (el) =>
    (el.onclick = () => {
      tab = el.dataset.tab;
      table();
      $('results').parentElement.scrollLeft = 0;
    }),
);
each(
  '[data-v]',
  (el) =>
    (el.onclick = () => {
      mode = el.dataset.v;
      view();
    }),
);
each(
  '[data-cut]',
  (b) =>
    (b.onclick = () => {
      cut = +b.dataset.cut;
      view();
    }),
);
$('ghost').setAttribute('aria-pressed', 'true');
$('fit').onclick = () => viewer?.fit();
$('ghost').onclick = () => {
  ghosted = !ghosted;
  $('ghost').setAttribute('aria-pressed', String(ghosted));
  viewer?.ghost(ghosted);
};
for (const [b, v] of [
  ['expand', 'viewer'],
  ['ifcExpand', 'ifcViewer'],
])
  $(b).onclick = () => {
    const yes = $(v).classList.toggle('enlarged');
    $(b).setAttribute('aria-pressed', String(yes));
  };
$('offset').oninput = (e) => {
  p[['depth', 'drop', 'shift'][idx]] = +e.target.value;
  draw();
};
$('target').oninput = (e) => {
  p.target = +e.target.value;
  draw();
};
$('seeFits').onclick = () => go('design');
$('allLimits').onclick = () => $('edit').click();
$('optimize').onclick = () => {
  let msg = 'No combination fits. Use Design search to review the failed checks.';
  if (idx === 1 || idx === 2) {
    const val = fitOffset(p, idx);
    if (val == null)
      msg =
        'No shared ' +
        (idx === 1 ? 'drop' : 'shift') +
        ' passes. ' +
        (scan.candidates.length ? 'Try the independent route.' : 'Review the limits.');
    else {
      const k = idx === 1 ? 'drop' : 'shift';
      p[k] = val;
      draw();
      msg = 'Minimum ' + k + ' is ' + fmt(val) + ' mm at the current limits.';
    }
  } else if (scan.picks.cost) {
    const c = scan.picks.cost;
    spec = [c.d, c.f];
    idx = 3;
    draw();
    msg = 'Lowest cost among ' + fmt(scan.candidates.length) + ' passing layouts.';
  }
  $('fitnote').textContent = msg;
  $('fitnote').hidden = false;
};
function report() {
  // Printing a lesson or an IFC review must not substitute a different bay.
  const paper = $('report');
  if (page === 'learn') {
    paper.replaceChildren();
    const chapter = $('lesson').cloneNode(true);
    chapter
      .querySelectorAll('button:not(.lessonFigure),.lessonFigure span,.demo small')
      .forEach((el) => el.remove());
    chapter.querySelector('.navLesson')?.remove();
    const answer = chapter.querySelector('input');
    const text = document.createElement('p');
    text.textContent = answer.value || 'My answer   ________________________';
    answer.parentElement.replaceWith(text);
    if (!chapter.querySelector('details').open) chapter.querySelector('details').remove();
    chapter.querySelectorAll('[id]:not(pattern)').forEach((el) => el.removeAttribute('id'));
    chapter.removeAttribute('id');
    chapter.querySelectorAll('pattern').forEach((node) => (node.id = 'printLessonHatch'));
    chapter
      .querySelectorAll('[fill="url(#lessonHatch)"]')
      .forEach((node) => node.setAttribute('fill', 'url(#printLessonHatch)'));
    paper.append(chapter);
    return;
  }
  if (page === 'inspect') {
    paper.replaceChildren();
    const add = (tag, value) => {
      const el = document.createElement(tag);
      el.textContent = value;
      paper.append(el);
    };
    add('h1', 'BayLab · IFC review');
    if ($('icard').hidden) {
      add('p', 'Open a model to prepare an inspection record.');
      return;
    }
    add('h2', $('ifcTitle').textContent);
    for (const id of ['ifcStats', 'match', 'listed', 'billInfo'])
      if (!$(id).hidden) add('p', $(id === 'billInfo' ? 'visibleCost' : id).textContent);
    if (!$('objectInfo').hidden) {
      add('h2', $('itemName').textContent);
      for (const id of ['itemType', 'itemOrigin', 'itemSize', 'itemGuid', 'itemQuote'])
        if (!$(id).hidden) add('p', $(id).innerText);
    }
    add('h2', $('overlaps').textContent);
    add('p', $('ifcScreenNote').textContent);
    if (!$('reviewPane').hidden) {
      add('p', $('topicMessage').textContent);
      add('p', $('topicDescription').textContent);
    }
    if (!$('issueTools').hidden) {
      add('p', $('boxRange').textContent);
      add('p', $('issueNote').value);
    }
    add(
      'p',
      'Sample pricing covers visible, recognised quantities. Review clearances and solids separately.',
    );
    return;
  }
  const s = results[idx];
  const extra = nearby(p, s, mains);
  const profile = extra
    ? '<p><b>Level 04 · Six additional pairs</b> · ' +
      extra.status +
      '. ' +
      (extra.hits || extra.short
        ? extra.checks
            .filter((item) => item.finding !== 'Clear')
            .map((item) => item.run + ' / ' + item.main.tag + ' · ' + item.finding)
            .join(', ') + '.'
        : 'Closest at ' + fmt(extra.smallest, Number.isInteger(extra.smallest) ? 0 : 2) + ' mm.') +
      ' These checks cover the cold water and sprinkler mains and the power tray for the selected route.</p>'
    : '';
  $('report').innerHTML =
    '<h1>' +
    (sameBrief(p) ? 'Practice challenge' : nameOf(p)) +
    ' · Level 04</h1><p class="sub">BayLab / Practice model and sample rates / ' +
    seq(idx) +
    '</p><h2>Route comparison</h2><table>' +
    routeTable('overview', true) +
    '</table><p>' +
    insight() +
    '</p><h2>Section A–A · ' +
    cutInfo(p, s, cut).label +
    ' at ' +
    fmt(cutInfo(p, s, cut).x) +
    ' mm · ' +
    labels[idx] +
    '</h2>' +
    section(p, s, cut).replaceAll('hatch', 'reportHatch') +
    '<p class="sub">Duct ' +
    offsetLabel(s.spec[0]) +
    ' · Pipe ' +
    offsetLabel(s.spec[1]) +
    '. Headroom target ' +
    fmt(p.target) +
    ' mm. Required gap ' +
    s.required +
    ' mm, including ' +
    p.reserve +
    ' mm reserve. Below-service zone ' +
    p.under +
    ' mm. Straight between turns ≥ ' +
    p.spool +
    ' mm. ' +
    (s.issues.length
      ? s.issues.map((v) => v.x + ' vs ' + v.y + ' (' + v.issue + ')').join(', ') + '.'
      : 'No gap conflicts.') +
    '</p>' +
    profile +
    '<h2>Quantities and costs</h2><table>' +
    routeTable('cost', true) +
    '</table><p>HKD rates · Duct ' +
    p.ductRate +
    '/m², pipe ' +
    p.pipeRate +
    '/m, bends ' +
    p.ductBend +
    ' per duct turn and ' +
    p.pipeBend +
    ' per pipe turn. Duct skin = perimeter × centreline length.</p><p>Bay ' +
    p.length +
    ' × ' +
    p.width +
    ' mm. Slab underside ' +
    p.slab +
    ' mm, centre beam ' +
    p.spine +
    ' × ' +
    p.depth +
    ' mm, cross-beam depth ' +
    p.cross +
    ' mm. Duct and pipe centres ' +
    p.ductZ +
    ' and ' +
    p.pipeZ +
    ' mm. A drops ' +
    p.drop +
    ' mm. B shifts ' +
    p.shift +
    ' mm. C uses duct ' +
    offsetLabel(spec[0]) +
    ' and pipe ' +
    offsetLabel(spec[1]) +
    '.</p><p class="sub">Synthetic practice example. Check actual supports, insulation, fittings, maintenance access, performance and code separately. No construction approval.</p>';
}
function data(kind) {
  const s = results[idx],
    name = nameOf(p).replaceAll(' ', '-') + '-' + key[idx];
  if (kind === 'json') {
    const state = { ...saveState(p, s, spec), view: { mode, tab, cut } };
    const note = sameBrief(p) && drafts.get(revision(s));
    if (note) state.review = { offsets: s.spec, note };
    save(JSON.stringify(state, null, 2), 'application/json', name + '.json');
  }
  if (kind === 'revit') {
    save(JSON.stringify(revitModel(p, s), null, 2), 'application/json', name + '.revit.json');
    notify('Open this file with BayLab - Build model in Revit 2026. See Help for the kit.');
  }
  if (kind === 'ifc') save(exportModel(p, s, undefined, spec), 'application/x-step', name + '.ifc');
  if (kind === 'section')
    save(
      section(p, s, cut).replace(
        '</svg>',
        '<text x="18" y="23" font-size="13">BayLab · ' +
          seq(idx) +
          ' · ' +
          cutInfo(p, s, cut).label +
          ' at ' +
          fmt(cutInfo(p, s, cut).x) +
          ' mm · Local height ' +
          fmt(cutInfo(p, s, cut).height) +
          ' mm · Whole bay ' +
          s.status +
          ' · Sample</text></svg>',
      ),
      'image/svg+xml',
      name + '-section.svg',
    );
  if (kind === 'rates') save(studyCsv(p, results), 'text/csv;charset=utf-8', name + '-comparison.csv');
  if (kind === 'issues') save(checkCsv(p, results), 'text/csv;charset=utf-8', name + '-checks.csv');
  if (kind === 'search') {
    if (!scan.candidates.length) {
      notify('No passing routes to export.');
      return;
    }
    save(searchCsv(scan), 'text/csv;charset=utf-8', name + '-feasible.csv');
  }
  if (kind === 'print') {
    report();
    window.print();
  }
}
window.addEventListener('beforeprint', report);
function menu(on) {
  $('downloads').hidden = !on;
  $('export').setAttribute('aria-expanded', String(on));
}
$('export').onclick = () => menu($('downloads').hidden);
document.addEventListener('click', (e) => {
  if (!e.target.closest('.menubox')) menu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || modal.open) return;
  if (!$('downloads').hidden) {
    menu(false);
    $('export').focus();
  } else if ($('viewer').classList.contains('enlarged')) $('expand').click();
  else if ($('ifcViewer').classList.contains('enlarged')) $('ifcExpand').click();
});
each(
  '[data-out]',
  (b) =>
    (b.onclick = () => {
      menu(false);
      try {
        data(b.dataset.out);
      } catch (e) {
        notify('Could not export. ' + e.message);
      }
    }),
);
$('downloadDesigns').onclick = () => data('search');
$('openStudy').onclick = $('openIFC').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const files = [...e.target.files];
  if (!files.length) return;
  $('file').value = '';
  try {
    if (files.length === 1 && files[0].name.toLowerCase().endsWith('.bcfzip')) {
      await inspector.openPack(files[0]);
      return;
    }
    if (files.some((f) => f.name.toLowerCase().endsWith('.ifc'))) {
      await inspector.loadFiles(files);
      return;
    }
    if (files.length === 1 && files[0].name.toLowerCase().endsWith('.revit.json'))
      throw Error('Open this file with BayLab - Build model in Revit 2026. To reopen a study here, use Export → Save study.');
    if (files.length !== 1 || files[0].size > 100000)
      throw Error('Select one BayLab JSON study under 100 KB or up to three IFC files.');
    const saved = JSON.parse(await files[0].text());
    const { p: inputs, s, independent } = readState(saved);
    const { mode: display, tab: content, cut: station } = saved.view || {};
    const memo = saved.review;
    drafts.clear();
    const matching =
      sameBrief(inputs) &&
      typeof memo?.note === 'string' &&
      memo.note.length <= 3000 &&
      JSON.stringify(memo.offsets) === JSON.stringify(s.spec);
    if (matching) drafts.set(revision(s), memo.note);
    load(
      inputs,
      s.idx,
      independent,
      ['3d', 'plan', 'section'].includes(display) ? display : '3d',
      ['overview', 'cost', 'check'].includes(content) ? content : 'overview',
      [0, 1, 2, 3, 4].includes(station) ? station : 2,
    );
    if (matching) $('reviewRoute').click();
    notify(
      matching
        ? 'Study and review note reopened.'
        : memo
          ? 'Study reopened. A mismatched or invalid review note was skipped.'
          : 'Study opened.',
    );
  } catch (e) {
    notify(e instanceof SyntaxError ? 'Invalid JSON. The current study was retained.' : e.message);
  }
};
draw();
// A companion page can open any lesson or the exact model used in a trace.
// Only built-in case IDs and the eight exercise numbers are accepted.
function openLink() {
  const target = location.hash.slice(1);
  if (/^lesson-[1-8]$/.test(target)) {
    course.open(Number(target.at(-1)) - 1);
    go('learn');
  } else if (target === 'takeoff') inspector.sample('floor', true);
  else if (target === 'issues') inspector.openPack();
  else if (target === 'shade') inspector.sample('floor', 'shade');
  else if (target === 'search') go('design');
  else if (target === 'challenge') beginChallenge();
  else if (target === 'blocked')
    load(scenarios.find((s) => s.name === 'Blocked crossing').p, 0, null, 'section');
  else if (target === 'nearby') {
    load(review, 3, [520, 360], 'section');
    contextCheck.trial();
  } else if (target === 'start') load(review, 0, null, 'section');
  else if (inspector.entries.some((e) => e.id === target)) inspector.sample(target);
}
openLink();
window.addEventListener('hashchange', openLink);
