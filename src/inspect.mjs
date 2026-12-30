/* Truly offline IFC inspection. Bounding boxes are a screen for possible
   overlaps, never silently treated as a precise engineering check. */
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { gunzipSync, zipSync } from 'fflate';
import { issueFiles } from './issue.mjs';
import { restoreFromModel, csv } from './exchange.mjs';
import { fmt, price } from './draw.mjs';
import { checkModelSet, costLines, summary } from './qto.mjs';
import rates from '../quantities/Rate-library.json';
import { readIssues } from './open-issues.mjs';
const lib = 'BAYLAB_MODELS';
const packs = 'BAYLAB_TOPICS';
const unpack = (s) => gunzipSync(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
const $ = (id) => document.getElementById(id);
const option = (label, value) => new Option(label, value);
const dims = (item) => item.max.map((v, i) => Math.round(v - item.min[i]));
const sizeText = (item) =>
  dims(item)
    .map((v) => fmt(v))
    .join(' × ') + ' mm';
const range = (value) => Math.round(value / 10) * 10;
const isBeam = (item) => /^IFCBEAM/.test(item.type);
const isWall = (item) => /^IFCWALL/.test(item.type);
const isService = (item) => isRun(item) || item.type === 'IFCCABLECARRIERSEGMENT';
const isRun = (item) => /^IFC(PIPE|DUCT)(SEGMENT|FITTING)/.test(item.type);
const V = (...v) => new T.Vector3(...v);
function makeScene(host, select) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  host.replaceChildren(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'IFC orbit view. Select objects from the list or click a surface.');
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 1000000);
  camera.up.set(0, 0, 1);
  const scene = new T.Scene(),
    group = new T.Group();
  const sun = new T.DirectionalLight(0xfff0df, 2.2);
  sun.position.set(-5, -8, 12);
  scene.add(group, new T.HemisphereLight(0xf9fcff, 0xc5d3e2, 1.8), sun);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = 0.2;
  controls.maxZoom = 150;
  controls.zoomSpeed = 1.3;
  const ray = new T.Raycaster();
  let meshes = [],
    focus = null,
    span = 1,
    anchor = null,
    orthoWidth = 0,
    orthoHeight = 0,
    edge = null;
  const origin = V();
  const render = () => renderer.render(scene, camera);
  function snapshot() {
    const bg = scene.background;
    try {
      scene.background = new T.Color(0xf9fbfc);
      render();
      const png = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), (c) =>
        c.charCodeAt(0),
      );
      return {
        png,
        eye: camera.position.clone().add(origin).multiplyScalar(0.001).toArray(),
        dir: camera.getWorldDirection(V()).normalize().toArray(),
        up: V(0, 1, 0).applyQuaternion(camera.quaternion).normalize().toArray(),
        scale: (camera.top - camera.bottom) / camera.zoom / 1000,
      };
    } finally {
      scene.background = bg;
      render();
    }
  }
  controls.addEventListener('change', render);
  function resize() {
    let w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    let half = orthoWidth ? Math.max(orthoHeight, orthoWidth / aspect) / 2 : span / 2;
    Object.assign(camera, { left: -half * aspect, right: half * aspect, top: half, bottom: -half });
    camera.updateProjectionMatrix();
    render();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  function fit(plan = false, subset = null) {
    const box = new T.Box3();
    for (const m of meshes)
      if (m.visible && (!subset || subset.has(m.userData.item))) box.union(m.userData.bounds);
    if (box.isEmpty()) return;

    const centre = box.getCenter(V()),
      size = box.getSize(V()),
      dir = plan ? V(0, -0.0001, 1) : V(0.46, -1, 0.68);
    const aspect = host.clientWidth / Math.max(1, host.clientHeight);
    const width = plan ? size.x : 0.915 * size.x + 0.42 * size.y;
    const height = plan ? size.y : 0.22 * size.x + 0.52 * size.y + 0.86 * size.z;
    orthoWidth = Math.max(width, 500) * 1.14;
    orthoHeight = Math.max(height, 500) * 1.14;
    const back = Math.max(size.length() * 2, 20000);
    camera.near = 0.1;
    camera.far = Math.max(5000000, back * 5);
    camera.zoom = 1;
    controls.target.copy(centre);
    camera.position.copy(centre).addScaledVector(dir.normalize(), back);
    controls.update();
    resize();
  }
  function restoreCamera(t) {
    const eye = V(...t.eye)
      .multiplyScalar(1000)
      .sub(origin);
    const direction = V(...t.dir).normalize();
    const reach = controls.target.clone().sub(eye).dot(direction);
    if (reach <= 0 || reach > Math.max(1e7, span * 1000)) return;
    camera.position.copy(eye);
    controls.target.copy(eye).addScaledVector(direction, reach);
    camera.near = 0.1;
    camera.far = Math.max(reach * 5, 5000000);
    camera.zoom = 1;
    orthoWidth = 0.01;
    orthoHeight = t.scale * 1000;
    controls.update();
    resize();
  }
  function fitOverlap(pair) {
    const { lo, depth } = pair;
    if (!lo || !depth) return;
    const size = V(...depth);
    const centre = V(...lo)
      .addScaledVector(size, 0.5)
      .sub(origin);
    const wall = pair.b.type.startsWith('IFCWALL');
    const dir = wall ? V(1, -0.62, 0.42) : V(0.32, -1, 0.48);
    // Keep a piece of each element on both sides of the crossing.
    orthoWidth = Math.max(1420, size.x * 1.45 + 500, size.y * 1.5 + 500);
    orthoHeight = Math.max(1150, size.z * 2.3 + 550, size.x * 0.24 + 1200);
    const back = Math.max(20000, span * 2);
    camera.near = 0.1;
    camera.far = Math.max(back * 5, 5000000);
    camera.zoom = 1;
    controls.target.copy(centre);
    camera.position.copy(centre).addScaledVector(dir.normalize(), back);
    controls.update();
    resize();
  }
  function load(items) {
    meshes.forEach((o) => {
      o.geometry.dispose();
      o.material.dispose();
    });
    if (edge) {
      edge.geometry.dispose();
      edge.material.dispose();
      edge = null;
    }
    meshes = [];
    group.clear();
    const bounds = new T.Box3();
    for (const item of items) bounds.union(new T.Box3(V(...item.min), V(...item.max)));
    const o = bounds.getCenter(origin);
    span = bounds.getSize(V()).length();
    for (const item of items)
      for (const part of item.shapes) {
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(part.verts, 3));
        geo.setIndex(new T.BufferAttribute(part.idx, 1));
        geo.computeVertexNormals();
        const rgb = part.rgba;
        const color = new T.Color().setRGB(...rgb.slice(0, 3), T.SRGBColorSpace);
        if (rgb[0] > 0.98 && rgb[1] > 0.98 && rgb[2] > 0.98) color.set(0xc0cdd5);
        const mat = new T.MeshStandardMaterial({
          color,
          roughness: 0.8,
          side: T.DoubleSide,
          flatShading: true,
          transparent: rgb[3] < 0.98,
          opacity: Math.max(0.22, rgb[3]),
        });
        const m = new T.Mesh(geo, mat);
        m.position.set(...part.centre).sub(o);
        m.userData = {
          item,
          color,
          alpha: mat.opacity,
          bounds: new T.Box3(V(...item.min).sub(o), V(...item.max).sub(o)),
        };
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        meshes.push(m);
        group.add(m);
      }
    fit();
  }
  function show(visible, sel, fitNow = false) {
    focus = sel;
    let b = null;
    for (const m of meshes) {
      const { item, color, bounds } = m.userData;
      m.visible = visible.has(item);
      const veil =
        m.visible &&
        item !== sel &&
        visible.size > 1 &&
        $('xray').getAttribute('aria-pressed') === 'true' &&
        (item.type === 'IFCSLAB' || item.type.startsWith('IFCWALL'));
      m.userData.veiled = veil;
      m.material.opacity = veil ? 0.12 : m.userData.alpha;
      m.material.transparent = m.material.opacity < 0.98;
      m.material.depthWrite = !m.material.transparent;
      if (item === sel && m.visible) {
        m.material.color.set(0xff9848);
        b = bounds;
      } else m.material.color.copy(color);
    }
    if (edge) {
      group.remove(edge);
      edge.geometry.dispose();
      edge.material.dispose();
      edge = null;
    }
    if (b) {
      edge = new T.Box3Helper(b, 0xf86c2e);
      edge.material.depthTest = false;
      edge.renderOrder = 4;
      group.add(edge);
    }
    if (fitNow) fit();
    else render();
  }
  canvas.addEventListener('pointerdown', (e) => {
    anchor = [e.clientX, e.clientY];
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!anchor || Math.hypot(e.clientX - anchor[0], e.clientY - anchor[1]) > 4) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(((e.clientX - r.left) * 2) / r.width - 1, 1 - ((e.clientY - r.top) * 2) / r.height),
      camera,
    );
    const hits = ray.intersectObjects(
      meshes.filter((m) => m.visible),
      false,
    );
    // A translucent ceiling or wall should not intercept a pick on a visible
    // service. Keep the surface itself selectable where nothing lies behind it.
    const hit = hits.find((h) => !h.object.userData.veiled) ?? hits[0];
    if (hit) select(hit.object.userData.item);
  });
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Home') fit();
    if (e.key === 'Enter' && focus) fit(false, new Set([focus]));
  });
  return { load, show, fit, resize, render, snapshot, fitOverlap, restoreCamera };
}

// An axis-aligned envelope check is deliberately conservative. Slice by X
// first to keep the number of comparisons reasonable in a federated file.
function screen(items, walls) {
  const beams = items.filter(walls ? isWall : isBeam).sort((a, b) => a.min[0] - b.min[0]);
  const hits = [];
  let checked = 0,
    truncated = false;
  outer: for (const svc of items.filter(walls ? isService : isRun))
    for (const b of beams) {
      if (b.min[0] >= svc.max[0]) break;
      if (++checked > 3000000 || hits.length >= 5000) {
        truncated = true;
        break outer;
      }
      if (b.max[0] <= svc.min[0]) continue;
      const depth = svc.min.map((v, i) => Math.min(b.max[i], svc.max[i]) - Math.max(v, b.min[i]));
      if (!depth.every((x) => x > 0.1)) continue;
      // Openings divide the wall into panels. A whole-wall bounding box would
      // continue to flag services inside a reserved void.
      let intersection = null,
        lo = null;
      part: for (const u of svc.shapes)
        for (const v of b.shapes) {
          const d = u.min.map((x, i) => Math.min(v.max[i], u.max[i]) - Math.max(x, v.min[i]));
          if (d.every((x) => x > 0.1)) {
            intersection = d;
            lo = u.min.map((x, i) => Math.max(x, v.min[i]));
            break part;
          }
        }
      if (intersection) hits.push({ b, svc, depth: intersection, lo });
    }
  return { hits, truncated };
}
function selectionMenu(el, names, placeholder) {
  el.replaceChildren(option(placeholder, ''), ...names.map((v) => option(v, v)));
}
export function makeInspector({ notify, open, adopt, save }) {
  let items = [],
    source = [],
    graphic = null,
    visible = [],
    chosen = null,
    isolated = null,
    report = null,
    verified = null,
    activeJob = null,
    cache = null;
  const scene = () => {
    if (!graphic) {
      try {
        graphic = makeScene($('modelStage'), select);
      } catch {
        $('modelStage').textContent = 'WebGL 2 unavailable. Use the object list and dimensions.';
      }
    }
    return graphic;
  };
  let takeoff = { all: [] },
    modelFiles = [],
    activePair = null;
  // Restoring the original after checking a revision builds fresh objects.
  // Keep unsaved notes in memory, tied to the exact files, IDs and extents.
  const drafts = new Map();
  const draftKey = (pair) =>
    JSON.stringify([pair.b, pair.svc].map((o) => [modelFiles[o.source], o.guid || o.id, o.min, o.max]));
  let topics = [];
  const currentTopic = () => topics[Number($('topics').value)];
  function caseFor(t) {
    if (t.sources.length !== 1) return null;
    return lib.find((m) => m.file === t.sources[0]) || null;
  }
  function revisionFor(t) {
    const id = caseFor(t)?.id;
    return (
      { 'West-before': 'West-shared', 'East-before': 'East-shared', 'core-before': 'core-after' }[id] ||
      null
    );
  }
  function reviewMessage(txt) {
    $('topicMessage').textContent = txt;
  }
  function applyTopic(revised) {
    const t = currentTopic();
    if (!t) return;
    const match = t.guids.map((g) => items.filter((o) => o.guid === g));
    if (match.some((list) => list.length !== 1)) {
      reviewMessage(
        'The pair does not match unique IDs in this model. Load the exact IFC, then reopen the issue.',
      );
      return;
    }
    const [a, b] = match.map((list) => list[0]);
    const obstacle = isWall(a) || isBeam(a) ? a : b;
    const service = obstacle === a ? b : a;
    const scope = isWall(obstacle) ? 'wall' : 'beam';
    if (!(scope === 'wall' ? isService(service) : isBeam(obstacle) && isRun(service))) {
      reviewMessage('This pair falls outside the beam and wall checks. Review the element classes.');
      return;
    }
    const seq = new Set([obstacle, service]);
    if (revised && scope === 'beam') {
      const prefix = service.tag.slice(0, 6);
      for (const o of items) if (isRun(o) && o.tag.startsWith(prefix)) seq.add(o);
    }
    $('screenScope').value = scope;
    analyse(seq);
    restoreFilters();
    isolated = seq;
    chosen = service;
    const hits = report.hits.filter((pair) => pair.b === obstacle && seq.has(pair.svc));
    if (!revised && hits.length) {
      const index = report.hits.indexOf(hits[0]);
      if (index >= 150) $('pairs').append(option(obstacle.name + ' × ' + service.name, String(index)));
      $('pairs').value = String(index);
    }
    refresh();
    if (!revised) {
      graphic?.restoreCamera(t);
      reviewMessage(
        'Original · ' +
          t.sources.join(' + ') +
          ' · ' +
          hits.length +
          ' possible overlap' +
          (hits.length === 1 ? '' : 's') +
          ' in this pair.',
      );
    } else {
      reviewMessage(
        'Revision · ' +
          modelFiles.join(' + ') +
          ' · ' +
          hits.length +
          ' possible overlap' +
          (hits.length === 1 ? '' : 's') +
          ' in this selection. Confirm the solids, clearances and any outstanding reviews.',
      );
    }
  }
  function showTopic(revised = false) {
    const t = currentTopic();
    if (!t) return;
    const sampleModel = caseFor(t);
    $('showRevision').hidden = !revisionFor(t);
    $('topicDescription').textContent = 'Original issue note · ' + t.note;
    reviewMessage('Opening the linked geometry…');
    if (
      !revised &&
      t.sources.every((v) => modelFiles.includes(v)) &&
      t.guids.every((g) => items.some((o) => o.guid === g)) &&
      !activeJob
    ) {
      applyTopic(false);
      return;
    }
    const id = revised ? revisionFor(t) : sampleModel?.id;
    if (!id) {
      reviewMessage('Open ' + t.sources.join(' + ') + ' first. Then reopen the .bcfzip.');
      return;
    }
    sample(id, revised ? 'revision' : 'review');
  }
  async function openPack(file) {
    try {
      if (file && file.size > 8 * 1024 * 1024) throw Error('Choose a BayLab issue pack under 8 MB.');
      const records = file
        ? readIssues(new Uint8Array(await file.arrayBuffer()))
        : packs.flatMap((encoded) =>
            readIssues(Uint8Array.from(atob(encoded), (s) => s.charCodeAt(0))),
          );
      topics = records;
      $('topicLabel').textContent =
        'BCF 2.1 · ' + records.length + ' issue' + (records.length === 1 ? '' : 's');
      $('topics').replaceChildren(
        ...records.map((t, i) =>
          option(
            i + 1 + ' · ' + t.sources[0].replace(/-before\.ifc$/i, '') + ' · ' + t.title,
            String(i),
          ),
        ),
      );
      open();
      $('reviewPane').hidden = false;
      showTopic();
    } catch (e) {
      notify(e.message);
    }
  }
  $('cases').onclick = () => openPack();
  $('topics').onchange = $('showTopic').onclick = () => showTopic();
  $('showRevision').onclick = () => showTopic(true);
  $('closeTopics').onclick = () => {
    $('reviewPane').hidden = true;
  };
  function pairPanel() {
    const index = $('pairs').value;
    const pair = index === '' ? null : report?.hits[Number(index)];
    const both = pair && visible.length === 2 && visible.includes(pair.svc) && visible.includes(pair.b);
    if (pair && !both && isolated?.size !== 2) $('pairs').value = '';
    const ready = both && graphic;
    $('issueTools').hidden = !ready;
    if (!ready) {
      activePair = null;
      return;
    }
    if (activePair !== pair) $('issueNote').value = drafts.get(draftKey(pair)) || '';
    $('boxRange').textContent =
      'Common bounds · ' +
      pair.depth.map((n) => fmt(n, 1)).join(' × ') +
      ' mm, X/Y/Z. Confirm on solids.';
    activePair = pair;
  }
  $('issueNote').oninput = () => {
    if (!activePair) return;
    const key = draftKey(activePair);
    if ($('issueNote').value) drafts.set(key, $('issueNote').value);
    else drafts.delete(key);
  };
  $('fitIssue').onclick = () => {
    if (activePair) graphic?.fitOverlap(activePair);
  };
  $('saveIssue').onclick = () => {
    if (!activePair || activeJob) return;
    try {
      const pair = activePair;
      const parts = issueFiles(pair, modelFiles, graphic.snapshot(), $('issueNote').value);
      save(
        zipSync(parts, { level: 4 }),
        'application/zip',
        'review-' + (Number($('pairs').value) + 1) + '.bcfzip',
      );
      notify('BCF saved with the current camera, image, two object IDs and review note.');
    } catch (error) {
      notify(error.message);
    }
  };
  function describe(o) {
    const panel = $('propertySets'),
      quote = $('itemQuote');
    panel.replaceChildren();
    quote.replaceChildren();
    $('itemData').hidden = !o.data?.length;
    $('itemData').open = false;
    const child = (elem, tag, content) => {
      const el = document.createElement(tag);
      el.textContent = content;
      elem.append(el);
      return el;
    };
    for (const s of o.data || []) {
      child(panel, 'strong', s.name);
      const dl = child(panel, 'dl', '');
      for (const [key, val] of s.rows) {
        child(dl, 'dt', key);
        child(dl, 'dd', val);
      }
    }
    if (o.data?.length)
      child(
        panel,
        'p',
        'Raw IFC values in model units. Sample lengths use mm, areas m² and volumes m³.',
      );
    const lines = costLines(o, rates);
    quote.hidden = !lines.length;
    if (!lines.length) return;
    child(quote, 'strong', 'Sample takeoff');
    const source = o.data.find((s) => s.name === 'BayLab_Study');
    const d = Object.fromEntries(source.rows);
    if (lines[0].code === 'DU' && +d.LengthMm && +d.WidthMm && +d.HeightMm) {
      const per = (2 * (Number(d.WidthMm) + Number(d.HeightMm))) / 1000;
      child(quote, 'p', fmt(d.LengthMm / 1000, 2) + ' m × ' + fmt(per, 2) + ' m perimeter');
    }
    for (const row of lines) {
      child(quote, 'p', row.code + ' · ' + row.label);
      child(
        quote,
        'b',
        row.qty + ' ' + row.unit + ' × ' + price(row.rate) + ' = ' + price(row.cost, 2),
      );
    }
    if (o.tag === '04-W-SD-04-03') child(quote, 'p', 'Workbook · Audit G23 checks DU only.');
  }
  function calcVisible() {
    takeoff = summary(visible, rates);
    $('billInfo').hidden = !takeoff.all.length;
    $('visibleCost').textContent =
      fmt(takeoff.priced) +
      ' of ' +
      fmt(visible.length) +
      ' priced · ' +
      price(takeoff.total, 2) +
      ' sample';
  }
  $('billCsv').onclick = () => {
    if (!takeoff.all.length) return;
    const table = [
      [
        'Model',
        'Floor',
        'Element',
        'IFC tag',
        'GlobalId',
        'Rate ID',
        'Scope',
        'Unit',
        'Quantity',
        'Sample HKD per unit',
        'Sample amount HKD',
      ],
    ];
    for (const { item: o, code, label, unit, qty, rate, cost } of takeoff.all)
      table.push([
        source[o.source],
        o.floor,
        o.name,
        o.tag,
        o.guid,
        code,
        label,
        unit,
        qty,
        rate,
        cost,
      ]);
    save(csv(table), 'text/csv;charset=utf-8', 'IFC-visible-sample.csv');
  };
  function select(item) {
    chosen = item;
    const o = chosen;
    $('objectInfo').hidden = !o;
    if (o) {
      describe(o);
      $('itemName').textContent = o.name;
      $('itemType').textContent = o.type + ' · #' + o.id + (o.tag ? ' · ' + o.tag : '');
      $('itemSize').textContent = 'Bounds · ' + sizeText(o);
      $('itemGuid').textContent = o.guid || 'No GlobalId';
      $('itemOrigin').textContent = source[o.source] + (o.floor ? ' · ' + o.floor : '');
      const [x, y, z] = dims(o),
        w = Math.min(x, y);
      $('adopt').hidden = !isBeam(o) || w < 300 || w > 1000 || z < 300 || z > 1400;
      $('adopt').textContent = 'Try ' + range(w) + ' × ' + range(z) + ' mm in the lab';
      $('itemActions').hidden = false;
    }
    drawList();
    graphic?.show(new Set(visible), chosen);
  }
  function drawList() {
    const list = $('objectList');
    list.replaceChildren();
    const show = visible.slice(0, 150);
    if (chosen && visible.includes(chosen) && !show.includes(chosen)) show.unshift(chosen);
    for (const o of show) {
      const b = document.createElement('button'),
        line = document.createElement('span');
      b.setAttribute('aria-pressed', String(o === chosen));
      line.textContent = o.name;
      b.append(line);
      b.title = o.type + ' · ' + sizeText(o);
      const id = document.createElement('small');
      id.textContent = '#' + o.id;
      b.append(id);
      b.onclick = () => select(o);
      list.append(b);
    }
    $('listed').textContent =
      fmt(visible.length) + ' visible' + (visible.length > 150 ? ' · first 150 listed' : '');
    $('emptyModel').hidden = visible.length > 0;
  }
  function refresh(reframe = true) {
    const query = $('filter').value.trim().toLowerCase(),
      type = $('type').value,
      storey = $('storey').value;
    visible = items.filter(
      (o) =>
        (!isolated || isolated.has(o)) &&
        (!storey || storey === o.floor) &&
        (!type || o.type === type) &&
        (!query || [o.name, o.guid, o.tag, o.type, o.id].join(' ').toLowerCase().includes(query)),
    );
    if (!visible.includes(chosen)) chosen = null;
    $('showAll').hidden = !(isolated || type || storey || query);
    calcVisible();
    select(chosen);
    if (reframe) graphic?.fit();
    pairPanel();
  }
  function restoreFilters() {
    isolated = null;
    $('filter').value = '';
    $('type').value = '';
    $('storey').value = '';
    chosen = null;
  }
  function analyse(priority) {
    const walls = $('screenScope').value === 'wall';
    report = screen(items, walls);
    const { hits, truncated } = report;
    // A large model can hit the scan limit before a linked BCF pair.
    // Check that selection directly before reporting a clear revision.
    if (truncated && priority) {
      for (const pair of screen([...priority], walls).hits) {
        if (!hits.some((h) => h.b === pair.b && h.svc === pair.svc)) hits.push(pair);
      }
    }
    const services = items.filter(walls ? isService : isRun).length,
      beams = items.filter(walls ? isWall : isBeam).length;
    $('overlaps').textContent =
      beams && services
        ? fmt(hits.length) + (truncated ? '+' : '') + ' possible overlaps'
        : 'No relevant pairs';
    $('pairs').hidden = !hits.length;
    $('pairCsv').hidden = !hits.length;
    $('pairs').replaceChildren(
      option('Select a pair to isolate', ''),
      ...hits.slice(0, 150).map(({ b, svc }, i) => option(b.name + ' × ' + svc.name, String(i))),
    );
    $('ifcScreenNote').textContent =
      fmt(beams) +
      (walls ? ' walls · ' : ' beams · ') +
      fmt(services) +
      (walls ? ' pipes, ducts or trays. ' : ' pipe or duct elements. ') +
      (truncated ? 'Partial scan. ' : '') +
      (hits.length > 150 ? 'First 150 pairs listed. Export CSV for all reported pairs. ' : '') +
      'World-aligned shape bounds across all loaded elements. Verify shortlisted pairs using actual solids.';
  }
  $('screenScope').onchange = () => {
    restoreFilters();
    refresh();
    analyse();
    pairPanel();
  };
  function install(list, names, fileNames) {
    modelFiles = fileNames;
    $('xray').setAttribute('aria-pressed', String(list.length === 1 && !!list[0].meta));
    items = list.flatMap((m) => m.items);
    source = names;
    verified = null;
    $('ifcTitle').textContent = names.join(' + ');
    $('ifcStats').textContent =
      list.map((m) => m.schema).join(' + ') +
      ' · ' +
      fmt(items.length) +
      ' elements · ' +
      fmt(list.reduce((n, i) => n + i.triangles, 0)) +
      ' triangles';
    let msg = 'IFC inspection · geometry and tags';
    if (list.some((m) => m.partial))
      msg = 'Some property records could not be read. Check quantities in the source.';
    else if (items.some((o) => o.data?.some((set) => set.name === 'BayLab_Takeoff')))
      msg =
        'Bill uses visible BayLab quantities and sample rates. The clash check covers all loaded objects.';
    if (list.length === 1 && list[0].meta) {
      try {
        verified = restoreFromModel(list[0].meta, items);
        if (verified) msg = 'BayLab inputs match element tags, types and bounds.';
      } catch {
        msg = 'Study data differs from the IFC. Inspection only.';
      }
    }
    $('match').textContent = msg;
    $('recover').hidden = !verified;
    const group = (k) => [...new Set(items.map((o) => o[k]).filter(Boolean))].sort();
    selectionMenu($('type'), group('type'), 'All classes');
    selectionMenu($('storey'), group('floor'), 'All floors');
    $('screenScope').value = items.some(isBeam) ? 'beam' : items.some(isWall) ? 'wall' : 'beam';
    analyse();
    $('icard').hidden = false;
    $('placeholder').hidden = true;
    restoreFilters();
    scene()?.load(items);
    refresh();
  }
  function run(files, names, trace = false, fileNames = names, sampleId = '') {
    if (activeJob) activeJob.stop();
    if (!cache)
      cache = URL.createObjectURL(
        new Blob([unpack('BAYLAB_WORKER_GZIP')], { type: 'text/javascript' }),
      );
    $('ifcLoading').hidden = false;
    $('ifcLoading').textContent = 'Opening geometry locally…';
    const job = new Worker(cache);
    function stop() {
      job.terminate();
      clearTimeout(timer);
      $('ifcLoading').hidden = true;
      activeJob = null;
    }
    activeJob = { stop };
    const timer = setTimeout(() => {
      stop();
      notify('Reading timed out. Try a smaller floor or discipline model.');
    }, 60000);
    job.onerror = (e) => {
      stop();
      e.preventDefault();
      notify('IFC worker failed. Please open in Chrome.');
      console.warn(e.message);
    };
    job.onmessage = (e) => {
      stop();
      if (e.data.error) {
        notify(e.data.error);
        return;
      }
      try {
        checkModelSet(e.data.list);
      } catch (err) {
        notify(err.message);
        return;
      }
      try {
        if (!['review', 'revision'].includes(trace)) $('reviewPane').hidden = true;
        $('sampleIfc').value = sampleId;
        install(e.data.list, names, fileNames);
        if (trace === 'review' || trace === 'revision') applyTopic(trace === 'revision');
        else if (trace?.tag) {
          const tags = ['04-CW-M', '04-SP-M', '04-CT-M'];
          const target = items.find((o) => o.tag === trace.tag);
          if (!target) return notify('This IFC does not contain the selected run.');
          restoreFilters();
          isolated = new Set(items.filter((o) => tags.includes(o.tag)));
          chosen = target;
          refresh();
          if (window.innerWidth < 750) $('objectInfo').scrollIntoView({ block: 'center' });
        } else if (trace) traceCost(trace === 'shade');
      } catch (err) {
        notify('Unable to show this model. ' + err.message);
        console.warn(err);
      }
    };
    job.postMessage(files, files);
  }
  async function loadFiles(files) {
    try {
      if (!files.length) return;
      if (files.length === 1 && files[0].name.toLowerCase().endsWith('.bcfzip'))
        return openPack(files[0]);
      if (files.length > 3 || files.reduce((v, f) => v + f.size, 0) > 32 * 1024 * 1024)
        throw Error('Choose up to 3 IFC files totalling at most 32 MB.');
      if (files.some((f) => !f.name.toLowerCase().endsWith('.ifc')))
        throw Error('Select uncompressed .ifc files.');
      const bytes = await Promise.all(files.map((f) => f.arrayBuffer()));
      for (const b of bytes)
        if (!new TextDecoder().decode(b.slice(0, 500)).includes('ISO-10303-21'))
          throw Error('Invalid IFC STEP header.');
      open();
      run(
        bytes,
        files.map((f) => f.name),
      );
    } catch (e) {
      notify(e.message);
    }
  }
  function traceCost(shade) {
    const target = items.find((o) => o.tag === (shade ? '04-SH-S02' : '04-W-SD-04-03'));
    if (!target) return;
    restoreFilters();
    chosen = target;
    isolated = new Set(
      items.filter((o) =>
        shade ? ['04-SH-S02', '04-W-S02'].includes(o.tag) : /^04-W-(SD-04-|FW-04-)/.test(o.tag),
      ),
    );
    refresh();
    if (window.innerWidth < 750) $('objectInfo').scrollIntoView({ block: 'center' });
  }
  function sample(id, trace = false) {
    const m = lib.find((t) => t.id === id);
    if (!m) return;
    $('sampleIfc').value = id;
    open();
    run(
      (m.parts || [m.content]).map((v) => unpack(v).buffer),
      m.names || [m.name],
      trace,
      m.names || [m.file],
      id,
    );
  }
  for (const entry of lib) $('sampleIfc').append(option(entry.name, entry.id));
  $('trace').onclick = () => sample('floor', true);
  $('sampleIfc').onchange = () => sample($('sampleIfc').value);
  $('recover').onclick = () => {
    if (verified) adopt(verified);
  };
  $('adopt').onclick = () => {
    if (!chosen || $('adopt').hidden) return;
    const [x, y, z] = dims(chosen);
    adopt(null, { spine: range(Math.min(x, y)), depth: range(z) });
  };
  $('xray').onclick = () => {
    $('xray').setAttribute('aria-pressed', String($('xray').getAttribute('aria-pressed') !== 'true'));
    graphic?.show(new Set(visible), chosen);
  };
  $('ifcFit').onclick = () => graphic?.fit();
  $('ifcPlan').onclick = () => graphic?.fit(true);
  $('filter').oninput = () => refresh();
  $('type').onchange = $('storey').onchange = () => refresh();
  $('showAll').onclick = () => {
    restoreFilters();
    $('pairs').value = '';
    refresh();
  };
  $('ifcIsolate').onclick = () => {
    const o = chosen;
    restoreFilters();
    chosen = o;
    isolated = new Set([o]);
    refresh();
  };
  $('ifcZoom').onclick = () => {
    if (chosen) graphic?.fit(false, new Set([chosen]));
  };
  $('pairs').onchange = () => {
    const value = $('pairs').value;
    if (!value) return $('showAll').click();
    const { b, svc } = report.hits[Number(value)];
    restoreFilters();
    isolated = new Set([b, svc]);
    chosen = svc;
    refresh();
  };
  $('pairCsv').onclick = () =>
    save(
      csv([
        [
          'Status',
          'Structure model',
          'Structure GUID',
          'Beam or wall',
          'Service model',
          'Service GUID',
          'Service',
          'Box overlap X mm',
          'Y mm',
          'Z mm',
        ],
        ...report.hits.map(({ b, svc, depth }) => [
          'Review bounding boxes',
          source[b.source],
          b.guid,
          b.name,
          source[svc.source],
          svc.guid,
          svc.name,
          ...depth.map((x) => +x.toFixed(3)),
        ]),
      ]),
      'text/csv',
      'IFC-screen.csv',
    );
  const stage = $('inspect');
  stage.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  stage.addEventListener('drop', (e) => {
    e.preventDefault();
    loadFiles([...e.dataTransfer.files]);
  });
  return {
    sample,
    openPack,
    loadFiles,
    show() {
      if (!items.length && !activeJob && lib.length) sample(lib[0].id);
      else graphic?.resize();
    },
    entries: lib,
  };
}
