import { segments } from './solids.mjs';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
const V = (x, y, z) => new T.Vector3(x, y, z);
const vertices = (p) => V(...p);
function dispose(group) {
  group.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  group.clear();
}
function mesh(geometry, material, pos, group, id) {
  const m = new T.Mesh(geometry, material);
  m.position.copy(pos);
  m.castShadow = !material.transparent;
  m.receiveShadow = true;
  m.userData.id = id;
  group.add(m);
  return m;
}
function outline(obj, color = 0x56717e, alpha = 0.33) {
  const edges = new T.EdgesGeometry(obj.geometry, 20);
  let line = new T.LineSegments(
    edges,
    new T.LineBasicMaterial({ color, transparent: true, opacity: alpha }),
  );
  obj.add(line);
}
function box(group, size, center, color, id, edges = true, alpha = 1) {
  const m = mesh(
    new T.BoxGeometry(...size),
    new T.MeshStandardMaterial({
      color,
      roughness: 0.79,
      metalness: 0.08,
      opacity: alpha,
      transparent: alpha < 1,
      depthWrite: alpha === 1,
    }),
    center,
    group,
    id,
  );
  if (edges) outline(m);
  return m;
}
function segment(g, a, b, c, w = 1, dash = false) {
  const geo = new T.BufferGeometry().setFromPoints([a, b]);
  const mat = dash
    ? new T.LineDashedMaterial({ color: c, dashSize: 72, gapSize: 65, transparent: true, opacity: 0.62 })
    : new T.LineBasicMaterial({ color: c, transparent: true, opacity: w });
  const m = new T.Line(geo, mat);
  m.computeLineDistances();
  g.add(m);
}
function service(group, route) {
  const isDuct = route.kind === 'duct';
  for (const part of segments(route)) {
    const tris = [];
    for (const poly of part.faces)
      for (let i = 1; i < poly.length - 1; i++) tris.push(poly[0], poly[i], poly[i + 1]);
    const shape = new T.BufferGeometry();
    shape.setAttribute('position', new T.Float32BufferAttribute(part.vertices.flat(), 3));
    shape.setIndex(tris);
    const geo = shape.toNonIndexed();
    geo.computeVertexNormals();
    shape.dispose();
    const o = mesh(
      geo,
      new T.MeshStandardMaterial({
        color: isDuct ? 0x0f9f9b : 0xf36c39,
        roughness: 0.44,
        metalness: 0.06,
      }),
      vertices(part.start),
      group,
      route.id,
    );
    outline(o, isDuct ? 0x014f55 : 0xa33b1d, isDuct ? 0.6 : 0.48);
    if (!part.d[0]) continue;
    // Flush fabrication marks are display annotations, outside the takeoff.
    const n = Math.max(1, Math.round(part.length / (isDuct ? 1400 : 2200)));
    for (let j = 1; j < n; j++) {
      const [x, y, z] = part.start,
        pos = V(x + (part.length * j) / n, y, z);
      if (isDuct) box(group, [15, route.width + 1, route.height + 1], pos, 0x097475, route.id, false);
      else {
        const joint = mesh(
          new T.CylinderGeometry(route.width / 2 + 0.5, route.width / 2 + 0.5, 40, 32),
          new T.MeshStandardMaterial({ color: 0xb54624 }),
          pos,
          group,
          route.id,
        );
        joint.rotation.z = Math.PI / 2;
      }
    }
  }
}
export function makeViewer(host, tip) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', 'Corridor model. Drag to orbit, scroll to zoom, right drag to pan.');
  canvas.tabIndex = 0;
  if (!canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true }))
    return null;
  let renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  host.append(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 120000);
  camera.up.set(0, 0, 1);
  const scene = new T.Scene(),
    root = new T.Group(),
    structure = new T.Group(),
    markers = new T.Group();
  scene.add(root, structure, markers);
  scene.add(new T.HemisphereLight(0xf7fbff, 0xc8d3e4, 1.85));
  let sunlight = new T.DirectionalLight(0xfffaf3, 2.0);
  sunlight.position.set(1400, -5200, 19200);
  sunlight.target.position.set(5500, 1500, 1000);
  scene.add(sunlight, sunlight.target);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunlight.shadow.camera, {
    left: -11200,
    right: 13400,
    top: 9000,
    bottom: -7900,
    near: 1500,
    far: 45000,
  });
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.intensity = 0.52;
  sunlight.shadow.bias = -0.00045;
  sunlight.shadow.normalBias = 7;
  sunlight.shadow.radius = 5;
  let fill = new T.DirectionalLight(0xf1fbff, 0.84);
  fill.position.set(-7100, 4700, 5500);
  scene.add(fill);
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minZoom = 0.38;
  controls.maxZoom = 5.5;
  controls.zoomSpeed = 1;
  controls.rotateSpeed = 0.8;
  controls.enableDamping = false;
  let L = 0,
    W = 0,
    H = 0,
    zoomFit = 1,
    fade = true,
    lastP = null,
    lastS;
  const dim = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  dim.setAttribute('aria-hidden', 'true');
  dim.setAttribute(
    'style',
    'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden',
  );
  host.append(dim);
  function render() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!L || !w || !h) return;
    renderer.render(scene, camera);
    const anchors = [
      [0, 0],
      [L, 0],
      [0, W],
      [L, W],
    ]
      .map(([x, y]) => {
        const bottom = V(x, y, 0).project(camera),
          top = V(x, y, lastS.headroom).project(camera);
        return { x: ((1 + bottom.x) * w) / 2, a: ((1 - top.y) * h) / 2, b: ((1 - bottom.y) * h) / 2 };
      })
      .sort((a, b) => a.x - b.x);
    const { x, a, b } = anchors[0];
    const color = lastS.headroom >= lastP.target ? '#19645f' : '#b84237';
    if (x < 60 || x > w - 40 || a < 6 || b > h - 7 || b - a < 64) {
      dim.replaceChildren();
      return;
    }
    const mid = (a + b) / 2;
    dim.innerHTML =
      '<path d="M ' +
      (x - 26) +
      ' ' +
      a +
      ' v ' +
      (b - a) +
      ' M ' +
      (x - 32) +
      ' ' +
      a +
      ' h 32 M ' +
      (x - 32) +
      ' ' +
      b +
      ' h 32" stroke="' +
      color +
      '" stroke-width="1" fill="none"/>' +
      '<text transform="translate(' +
      (x - 35) +
      ',' +
      mid +
      ') rotate(-90)" fill="' +
      color +
      '" font-size="12" font-family="Plex,monospace" text-anchor="middle">' +
      lastS.headroom.toLocaleString('en-US') +
      ' mm</text>';
  }
  controls.addEventListener('change', render);
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const ratio = w / h;
    const hor = L * 0.97 + W * 0.26 + 630,
      vert = H * 0.75 + (L * 0.21 + W * 0.98) * 0.663 + 210;
    zoomFit = 1.03 * Math.max(hor / ratio, vert) * 0.5;
    Object.assign(camera, {
      left: -zoomFit * ratio,
      right: zoomFit * ratio,
      top: zoomFit,
      bottom: -zoomFit,
    });
    camera.updateProjectionMatrix();
    render();
  }
  function fit() {
    const target = V(L / 2, W / 2, H / 2 - 200);
    controls.target.copy(target);
    camera.position.copy(target).add(V(0.215, 1, 0.91).normalize().multiplyScalar(34000));
    camera.zoom = 1;
    controls.update();
    resize();
  }
  let ro = new ResizeObserver(resize);
  ro.observe(host);
  function set(p, s) {
    lastP = p;
    lastS = s;
    dispose(root);
    dispose(structure);
    dispose(markers);
    const reset = L !== p.length || W !== p.width || H !== p.slab;
    L = p.length;
    W = p.width;
    H = p.slab;
    for (let b of s.model.boxes) {
      if (b.id === 'F-05') continue;
      const size = b.max.map((m, i) => m - b.min[i]),
        center = vertices(b.max).lerp(vertices(b.min), 0.5),
        floor = b.kind === 'slab';
      box(
        floor ? root : structure,
        size,
        center,
        floor ? 0xe5eaee : b.id === 'B-01' ? 0x8195ae : 0xa4b5c7,
        b.id,
        true,
        floor ? 1 : fade ? 0.39 : 1,
      );
    }
    for (let x = 0; x <= L; x += 500)
      segment(root, V(x, 0, 2), V(x, W, 2), 0x71889d, x % 1000 === 0 ? 0.26 : 0.12);
    for (let y = 0; y <= W; y += 500)
      segment(root, V(0, y, 2), V(L, y, 2), 0x71889d, y % 1000 === 0 ? 0.26 : 0.12);
    for (let x of [L * 0.3 - 200, L * 0.7 + 200])
      for (let y of [0, W]) segment(root, V(x, y, 1), V(x, y, H - p.cross), 0x6e849c, 0.8, true);
    s.model.routes.forEach((r) => service(root, r));
    // Interference outlines are view annotations, never exported as model products.
    for (let q of s.issues.filter((q) => q.issue === 'Clash')) {
      let r = s.model.routes.find((r) => r.id === q.x);
      let b = s.model.boxes.find((b) => b.id === q.y);
      let [x, y, z] = r.points[r.points.length === 2 ? 0 : 2];
      x = b ? (b.min[0] + b.max[0]) / 2 : L / 2;
      if (q.y === 'B-01') x += (r.kind === 'pipe' ? 0.086 : -0.086) * L;
      if (q.y === 'B-02' || q.y === 'B-03') x += r.kind === 'pipe' ? 155 : -155;
      if (q.y === 'F-05') {
        z = r.points[0][2];
        x = L * 0.11;
        y = r.points[0][1];
      }
      let center = V(x, y, z),
        g = new T.SphereGeometry(149, 20, 16);
      const m = mesh(
        g,
        new T.MeshBasicMaterial({ color: 0xe12e4b, depthTest: false, transparent: true, opacity: 0.95 }),
        center,
        markers,
        'clash',
      );
      m.renderOrder = 12;
      const hoop = mesh(
        new T.SphereGeometry(265, 20, 16),
        new T.MeshBasicMaterial({ color: 0xe12e4b, depthTest: false, transparent: true, opacity: 0.27 }),
        center,
        markers,
        'clash',
      );
      hoop.renderOrder = 11;
    }
    if (reset) fit();
    else render();
  }
  const ray = new T.Raycaster();
  function hover(ev) {
    if (ev.buttons || ev.pointerType === 'touch') {
      tip.hidden = true;
      return;
    }
    const r = canvas.getBoundingClientRect(),
      x = ev.clientX - r.x,
      y = ev.clientY - r.y;
    ray.setFromCamera(new T.Vector2((x / r.width) * 2 - 1, 1 - (y / r.height) * 2), camera);
    const hit = ray
      .intersectObjects([root, ...(fade ? [] : [structure])], true)
      .find((h) => h.object.userData.id);
    let id = hit?.object.userData.id;
    if (!id) {
      tip.hidden = true;
      return;
    }
    const b = lastS.model.boxes.find((v) => v.id === id),
      p = lastP;
    let msg = b
      ? b.kind === 'beam'
        ? 'Beam · soffit ' + b.min[2] + ' mm'
        : 'Floor slab · FFL 0'
      : id === 'SD-04'
        ? 'Smoke duct · ' + p.ductW + ' × ' + p.ductH + ' mm'
        : 'Fire pipe · Ø' + p.pipeD + ' mm';
    tip.textContent = id + '   ' + msg;
    tip.hidden = false;
    tip.style.left = Math.min(x + 15, r.width - tip.offsetWidth - 10) + 'px';
    tip.style.top = Math.max(y - 34, 4) + 'px';
  }
  canvas.addEventListener('pointermove', hover);
  canvas.addEventListener('pointerleave', () => (tip.hidden = true));
  canvas.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', '+', '-', '='].includes(e.key))
      return;
    e.preventDefault();
    if (e.key === 'Home') return fit();
    if (e.key.startsWith('Arrow')) {
      let d = camera.position.clone().sub(controls.target);
      let axis =
        e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? V(0, 0, 1) : V(-d.y, d.x, 0).normalize();
      d.applyAxisAngle(axis, ['ArrowRight', 'ArrowUp'].includes(e.key) ? -0.13 : 0.13);
      camera.position.copy(controls.target).add(d);
    } else {
      camera.zoom = T.MathUtils.clamp(camera.zoom * (e.key === '-' ? 0.87 : 1.15), 0.38, 5.5);
      camera.updateProjectionMatrix();
    }
    controls.update();
    render();
  });
  return {
    set,
    fit,
    resize,
    ghost(value) {
      fade = value;
      set(lastP, lastS);
    },
  };
}
