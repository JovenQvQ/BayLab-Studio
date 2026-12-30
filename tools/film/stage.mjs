// Each shot selects original model parts by IFC tag and material.
// Lengths are metres here, unlike the modelling tools where they are mm.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shoot, overlay } from './shots.mjs';

const v = (...c) => new T.Vector3(...c);
const width = 1920,
  height = 1080;
const gl = new T.WebGLRenderer({
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
gl.setSize(width, height);
gl.shadowMap.enabled = true;
gl.shadowMap.type = T.PCFShadowMap;
gl.shadowMap.autoUpdate = false;
gl.setClearColor(0xffffff, 0);
const canvas = document.createElement('canvas');
canvas.width = width;
canvas.height = height;
const ctx = canvas.getContext('2d', { alpha: false });
let model, timeline;
let previous, scene, cam, bbox, light;
const materials = {
  slab: 'dee5e8',
  beam: 'a1b3bb',
  spine: '45596c',
  duct: '1188bc',
  hydrant: 'f46a28',
  glass: '277286',
  ground: 'bac9bf',
  inside: 'eff2ee',
  column: 'bcc6c6',
  shaft: 'bbc9d1',
  board: 'c89223',
  door: 'd49657',
  power: 'd29519',
  wall: 'f1f0e5',
  cold: '24b7ce',
  sprinkler: 'b03860',
  tile: 'e6eeeb',
  paving: 'bccbcf',
  shade: 'e19b49',
  crane: 'ed9712',
  focus: '0e98c6',
  handle: '414c52',
  grid: 'a0b4b5',
  field: 'eaf0ed',
  sill: 'bdcaca',
  fault: 'd12452',
  white: 'ffffff',
};
const isBay = (name) => /^(West|East)/.test(name);
const isCore = (name) => /^Core/.test(name);
const cache = new Map();
function geom(vs, indices) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vs, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
// A one-metre repeat with filtered 8 mm joints. Raised strips shimmer once
// their projected width falls below a pixel in a moving walkthrough.
function tileFloor(geometry, material, levelZ) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  const paint = tile.getContext('2d');
  paint.fillStyle = '#' + materials.slab;
  paint.fillRect(0, 0, 256, 256);
  paint.strokeStyle = '#' + materials.grid;
  paint.lineWidth = 2;
  paint.strokeRect(0, 0, 256, 256);
  const map = new T.CanvasTexture(tile);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  material.map = map;
  material.color.set(0xffffff);

  // Only the walking surface gets joints. Other faces sample the tile centre.
  const pos = geometry.attributes.position;
  const uv = new T.BufferAttribute(new Float32Array(pos.count * 2).fill(0.5), 2);
  for (let i = 0; i < pos.count; i += 3) {
    if ([i, i + 1, i + 2].every((j) => Math.abs(pos.getZ(j) - levelZ) < 0.0001))
      for (let j = i; j < i + 3; j++) uv.setXY(j, pos.getX(j), pos.getY(j));
  }
  geometry.setAttribute('uv', uv);
}
function lightRig(scene, center, radius, indoor = false) {
  const hemi = new T.HemisphereLight(0xf3faff, 0xd6d7cf, indoor ? 2.3 : 1.9);
  hemi.position.set(0, 0, 1);
  scene.add(hemi);
  light = new T.DirectionalLight(0xfff6df, indoor ? 0.8 : 2.18);
  light.position.copy(center).addScaledVector(v(-0.46, -0.73, 1.1), radius * 2);
  light.target.position.copy(center);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.bias = -0.00016;
  light.shadow.normalBias = radius * 0.00065;
  const cs = light.shadow.camera;
  Object.assign(cs, {
    top: radius,
    bottom: -radius,
    left: -radius,
    right: radius,
    near: 0.05,
    far: 6 * radius,
  });
  cs.updateProjectionMatrix();
  scene.add(light, light.target);
  const rim = new T.DirectionalLight(0xcde6ff, 0.7);
  rim.position.copy(center).add(v(3, 1, 0.22));
  rim.target.position.copy(center);
  scene.add(rim, rim.target);
  scene.add(new T.AmbientLight(0xffffff, indoor ? 0.64 : 0.19));
}
function makeScene(shot) {
  const { view } = shot;
  const key = view;
  if (cache.has(key)) return cache.get(key);
  const env = new T.Scene();
  const piles = new Map(),
    edges = new Map();
  const bay = isBay(view),
    core = isCore(view),
    walk = view === 'lobby' || view === 'hall';
  const levelZ = view === 'lobby' ? 0 : 11.28;
  const floor = view === 'floor',
    site = view === 'site' || view === 'yard';
  function add(g, m, alpha = 1, outline = true, flat = false) {
    const id = m + ':' + alpha + ':' + flat;
    if (!piles.has(id)) piles.set(id, { m, alpha, flat, shapes: [] });
    if (outline && alpha === 1) {
      const line = new T.EdgesGeometry(g, 26);
      if (line.attributes.position.count) {
        const op =
          m === 'duct' || m === 'spine' || m === 'hydrant' || m === 'focus'
            ? 0.49
            : walk
              ? 0.19
              : bay || core
                ? 0.3
                : 0.135;
        if (!edges.has(op)) edges.set(op, []);
        edges.get(op).push(line);
      }
    }
    // Use flat normals on each triangle. Coplanar IFC faces stay visually flat.
    const a = g.index ? g.toNonIndexed() : g;
    if (!a.attributes.normal) a.computeVertexNormals();
    a.deleteAttribute('uv');
    a.deleteAttribute('color');
    piles.get(id).shapes.push(a);
  }
  function block(x, y, z, w, d, h, m, alpha = 1, outline = false, flat = false) {
    const g = new T.BoxGeometry(w, d, h);
    g.translate(x + w / 2, y + d / 2, z + h / 2);
    add(g, m, alpha, outline, flat);
  }
  function enrich(g, m, tag) {
    g.computeBoundingBox();
    const { min: p, max: q } = g.boundingBox;
    const w = q.x - p.x,
      h = q.z - p.z;
    if (m === 'glass' && w > 0.8) {
      const yy = p.y < 1 ? p.y - 0.01 : q.y - 0.04;
      for (let j = 0; j <= 3; j++) block(p.x + (w * j) / 3 - 0.027, yy, p.z, 0.054, 0.08, h, 'frame');
      block(p.x, yy, p.z + h * 0.74, w, 0.08, 0.054, 'frame');
      if (p.y < 1) block(p.x - 0.05, -0.15, p.z - 0.05, w + 0.1, 0.15, 0.05, 'sill');
    }
    if (m === 'door' && walk && w > 0.4) {
      // Lap the trim over the opening so its edges never coincide with the wall.
      for (const x of [p.x - 0.05, q.x - 0.01])
        block(x, p.y - 0.093, p.z, 0.06, 0.24, h + 0.05, 'frame');
      block(p.x + 0.01, p.y - 0.093, q.z - 0.01, w - 0.02, 0.24, 0.06, 'frame');
      if (tag.includes('-D-H')) return;
      for (const yy of [p.y - 0.025, q.y]) {
        if (w >= 1) block(p.x + 0.12, yy, p.z + 1.19, w * 0.35, 0.025, 0.73, 'glass');
        block(q.x - 0.27, yy, p.z + 1.01, 0.17, 0.047, 0.042, 'handle');
      }
    }
  }
  const include = (name, filter = () => true) => {
    for (let [tag, m, xyz, idx] of model.models[name]) {
      if (!filter(tag, m) || m === 'footing') continue;
      if (view === 'lobby' && (tag === '01-D-MAIN' || tag === '01-D-S05')) continue;
      if (bay && tag === 'F-05') continue;
      if (bay && view.endsWith('/detail') && m === 'slab') continue;
      if (bay && view.endsWith('/pipe') && !['hydrant', 'spine'].includes(m)) continue;
      if (bay && view.endsWith('/measure') && !['duct', 'hydrant', 'spine'].includes(m)) continue;
      if (bay && view.endsWith('/section')) {
        // Cut plane x = 6 m. The intersected legs are prismatic along X.
        let axes = [[], [], []];
        xyz.forEach((n, i) => axes[i % 3].push(n));
        if (Math.min(...axes[0]) > 6 || Math.max(...axes[0]) < 6) continue;
        const y = Math.min(...axes[1]),
          z = Math.min(...axes[2]),
          w = Math.max(...axes[1]) - y,
          h = Math.max(...axes[2]) - z;
        if (m === 'hydrant') {
          const cap = new T.CylinderGeometry(w / 2, w / 2, 0.025, 64);
          cap.rotateZ(Math.PI / 2);
          cap.translate(6.055, y + w / 2, z + h / 2);
          add(cap, m, 1, true);
        } else if (m !== 'slab') block(m === 'duct' ? 6.04 : 6, y, z, 0.024, w, h, m, 1, true);
        continue;
      }
      const g = geom(xyz, idx);
      if (site || walk) enrich(g, m, tag);
      let alpha = 1;
      if (bay && m === 'spine' && (name.includes('before') || name === 'East-copy')) alpha = 0.36;
      if (bay && m === 'spine' && view.endsWith('/measure')) alpha = 0.13;
      if (bay && m === 'beam') alpha = 0.31;
      if (bay && view.endsWith('/detail') && m === 'beam') continue;
      if (bay && view.endsWith('/measure') && m === 'duct' && tag !== 'SD-04-03') m = 'sill';
      if (bay && view.endsWith('/measure') && m === 'hydrant') alpha = 0.23;
      if (view.endsWith('/pipe') && m === 'spine') alpha = 0.32;
      if (
        core &&
        view.endsWith('/detail') &&
        tag.startsWith('04-WALL') &&
        tag !== '04-WALL-39' &&
        tag !== '04-WALL-43'
      )
        continue;
      add(g, m, alpha, true);
    }
  };
  if (site) {
    include(
      'Site-Logistics',
      (tag, m) =>
        m !== 'ground' &&
        !(view === 'yard' && (tag.includes('TC-') || tag.includes('TRUCK') || tag.includes('TYRE'))),
    );
    block(-5, -18, -1.2, 70, 50, 1.192, 'ground', 1, true);
    block(-1600, -1600, -2.5, 3200, 3200, 1.29, 'field');
  } else if (floor || walk) {
    const level = view === 'lobby' ? '01' : '04';
    include(
      'Faculty-Civil',
      (tag, m) =>
        tag.startsWith(level + '-') || (walk && tag === (view === 'lobby' ? '02' : '05') + '-SL'),
    );
    include('Faculty-Services', (tag) => tag.startsWith(level + '-'));
    if (view === 'lobby') block(-100, -100, -0.28, 200, 200, 0.265, 'paving');
    if (walk) {
      for (let j of [11.022, 13.91]) block(0, j, levelZ + 0.003, 60, 0.068, 0.003, 'frame');
    }
  } else if (bay) {
    include(view.split('/')[0]);
    if (!view.includes('/')) {
      for (let x = 0; x < 12.01; x += 0.5) block(x - 0.005, 0, 0.001, 0.01, 3, 0.001, 'grid');
      for (let y = 0; y <= 3; y += 0.5) block(0, y - 0.005, 0.001, 12, 0.01, 0.001, 'grid');
    }
  } else if (core) include(view.split('/')[0]);
  for (const { m, alpha, shapes, flat } of piles.values()) {
    if (!shapes.length) continue;
    const g = mergeGeometries(shapes);
    const mat = new T.MeshStandardMaterial({
      color: '#' + (materials[m] || model.colours[m]),
      side: T.DoubleSide,
      flatShading: true,
      metalness: 0.035,
      roughness: 0.79,
      transparent: alpha < 1,
      opacity: alpha,
      depthWrite: alpha === 1,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    if (walk && m === 'slab') tileFloor(g, mat, levelZ);
    const piece = new T.Mesh(g, mat);
    piece.castShadow = piece.receiveShadow = alpha === 1;
    env.add(piece);
  }
  for (const [opacity, pieces] of edges) {
    const g = mergeGeometries(pieces);
    env.add(
      new T.LineSegments(
        g,
        new T.LineBasicMaterial({ color: 0x173242, transparent: true, opacity, depthWrite: false }),
      ),
    );
  }
  const centre = bay ? v(6, 1.5, 2.0) : core ? v(32.25, 16.3, 12.9) : v(30, 10, walk ? 12 : 13);
  lightRig(env, centre, bay ? 7 : core ? 4 : walk ? 24 : floor ? 33 : 50, walk);
  if (walk) env.fog = new T.Fog(0xe2edf0, 9, 44);
  cache.set(key, env);
  // Limit render target memory through the long sequence.
  if (cache.size > 4) {
    const first = cache.keys().next().value;
    const old = cache.get(first);
    old.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
      o.shadow?.dispose();
    });
    cache.delete(first);
  }
  return env;
}
function prepare(data, beats) {
  model = data;
  timeline = beats;
  return [
    gl.getContext().getParameter(gl.getContext().RENDERER),
    Object.keys(model.models),
    timeline.length,
  ];
}
function render(beat, sec, raw = false, quality = 0.959, portrait = false) {
  const shot = shoot(beat, sec);
  const { eye, target, fov, view, ortho } = shot;
  const wide = width / height;
  if (view !== previous) {
    scene = makeScene(shot);
    gl.shadowMap.needsUpdate = true;
    previous = view;
  }
  if (ortho)
    cam = new T.OrthographicCamera(
      (-ortho * wide) / 2,
      (ortho * wide) / 2,
      ortho / 2,
      -ortho / 2,
      0.03,
      400,
    );
  else {
    // The road is only 8 mm above the ground. A close-up near plane loses
    // that separation at the aerial camera's distance, causing z-fighting.
    const near = view === 'site' ? 5 : 0.15;
    cam = new T.PerspectiveCamera(fov, wide, near, 400);
  }
  cam.up.set(0, 0, 1);
  cam.position.set(...eye);
  cam.lookAt(...target);
  cam.updateProjectionMatrix();
  // Film framing can be different from a clean plate for printed material.
  const dx = raw ? 0 : shot.dx || 0,
    dy = raw ? 0 : shot.dy || 0;
  cam.setViewOffset(width, height, -dx, -dy, width, height);
  gl.render(scene, cam);
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, shot.sky ? '#bdd8e6' : '#edf2f3');
  grad.addColorStop(1, shot.sky ? '#f8f7ed' : '#d9e6e7');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(gl.domElement, 0, 0);
  const project = (point) => {
    const p = v(...point).project(cam);
    return [(p.x + 1) * width * 0.5, (1 - p.y) * height * 0.5];
  };
  if (!raw) overlay(ctx, shot, beat, sec, timeline, project);
  if (raw) return canvas.toDataURL('image/png').split(',')[1];
  return canvas.toDataURL('image/jpeg', quality).split(',')[1];
}
window.film = { prepare, render };
