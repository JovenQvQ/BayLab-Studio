/*
  A dedicated Web Worker reads STEP data. The wasm binary is embedded at build
  time. No requests to file servers or external viewers are made.
*/
import {
  IfcAPI,
  IFCRELDEFINESBYPROPERTIES,
  IFCPROPERTYSINGLEVALUE,
  IFCRELCONTAINEDINSPATIALSTRUCTURE,
} from 'web-ifc';
const bytes = Uint8Array.from(atob('BAYLAB_IFC_WASM'), (c) => c.charCodeAt(0));
const objectURL = URL.createObjectURL(new Blob([bytes], { type: 'application/wasm' }));
const api = new IfcAPI();
const ready = api.Init(() => objectURL, true);
const value = (x) => (x == null ? '' : String(x.value ?? '').slice(0, 160));
// Keep only direct single-value attributes and explicit quantities. Do not
// traverse arbitrary linked objects or execute text found in an IFC file.
function readData(id, objects) {
  const entries = new Map(objects.map((o) => [o.id, o]));
  const rels = api.GetLineIDsWithType(id, IFCRELDEFINESBYPROPERTIES);
  const cache = new Map();
  let remaining = 80000,
    truncated = rels.size() > 50000;
  function setAt(ref) {
    if (cache.has(ref)) return cache.get(ref);
    const set = api.GetLine(id, ref);
    const rows = [],
      values = set?.HasProperties ?? set?.Quantities ?? [];
    if (values.length > 100) truncated = true;
    for (const p of values.slice(0, 100)) {
      const prop = api.GetLine(id, p.value);
      const key = value(prop?.Name);
      if (!key || key === 'BayLabStudy') continue;
      const val =
        prop?.NominalValue ??
        prop?.LengthValue ??
        prop?.AreaValue ??
        prop?.VolumeValue ??
        prop?.CountValue ??
        prop?.TimeValue ??
        prop?.WeightValue;
      const v = value(val);
      if (v !== '') rows.push([key, v]);
    }
    const data = { name: value(set?.Name) || 'IFC attributes', rows };
    cache.set(ref, data);
    return data;
  }
  for (let i = 0; i < Math.min(50000, rels.size()); i++) {
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    try {
      const relation = api.GetLine(id, rels.get(i));
      const ref = relation?.RelatingPropertyDefinition?.value;
      if (!ref) continue;
      for (const r of relation.RelatedObjects || []) {
        const item = entries.get(r.value);
        if (!item) continue;
        const data = setAt(ref);
        if (!data.rows.length) continue;
        item.data ??= [];
        if (item.data.length < 24 && remaining >= data.rows.length) {
          item.data.push(data);
          remaining -= data.rows.length;
        } else truncated = true;
      }
    } catch {
      truncated = true;
    }
  }
  return truncated;
}
function read(buffer, source, limit) {
  const input = new Uint8Array(buffer);
  const id = api.OpenModel(input, { COORDINATE_TO_ORIGIN: false, CIRCLE_SEGMENTS: 32 });
  if (id < 0) throw Error('Cannot read the IFC schema. Choose an uncompressed IFC STEP file.');
  try {
    let meta = null,
      triangles = 0,
      skipped = 0;
    const items = [],
      transfer = [],
      storeys = new Map();
    const rels = api.GetLineIDsWithType(id, IFCRELCONTAINEDINSPATIALSTRUCTURE);
    for (let i = 0; i < rels.size(); i++) {
      const relation = api.GetLine(id, rels.get(i)),
        ref = relation?.RelatingStructure?.value;
      if (!ref) continue;
      const name = value(api.GetLine(id, ref)?.Name);
      for (const r of relation.RelatedElements || []) storeys.set(r.value, name);
    }
    if (input.length < 1500000) {
      const props = api.GetLineIDsWithType(id, IFCPROPERTYSINGLEVALUE);
      for (let i = 0; i < props.size(); i++) {
        const prop = api.GetLine(id, props.get(i));
        if (prop?.Name?.value === 'BayLabStudy') {
          meta = String(prop.NominalValue?.value || '');
          break;
        }
      }
    }
    let failure = '';
    api.StreamAllMeshes(id, (m) => {
      if (failure) return;
      try {
        const n = m.expressID;
        const type = String(api.GetNameFromTypeCode(api.GetLineType(id, n))).toUpperCase();
        if (['IFCSPACE', 'IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE'].includes(type)) return;
        if (items.length >= limit.objects)
          throw Error('The model exceeds the 25,000 object viewer limit. Try a single floor.');
        const o = api.GetLine(id, n);
        const min = [Infinity, Infinity, Infinity],
          max = [-Infinity, -Infinity, -Infinity],
          shapes = [];
        for (let j = 0; j < m.geometries.size(); j++) {
          const part = m.geometries.get(j),
            t = part.flatTransformation;
          const geo = api.GetGeometry(id, part.geometryExpressID);
          try {
            const v = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize());
            const idx = new Uint32Array(api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize()));
            if (!idx.length || !v.length) continue;
            triangles += idx.length / 3;
            if (triangles > limit.triangles)
              throw Error('The model exceeds the 2 million triangle viewer limit. Try a smaller IFC.');
            const verts = new Float32Array(v.length / 2);
            const lo = [Infinity, Infinity, Infinity],
              hi = [-Infinity, -Infinity, -Infinity];
            // Keep an independent high-precision origin for large survey coordinates.
            const centre = [t[12] * 1000, -t[14] * 1000, t[13] * 1000];
            for (let k = 0; k < v.length; k += 6) {
              const u = v[k],
                w = v[k + 1],
                h = v[k + 2];
              const p = [
                (u * t[0] + w * t[4] + h * t[8]) * 1000,
                -(u * t[2] + w * t[6] + h * t[10]) * 1000,
                (u * t[1] + w * t[5] + h * t[9]) * 1000,
              ];
              for (let i = 0; i < 3; i++) {
                if (!Number.isFinite(p[i] + centre[i])) throw Error('Invalid IFC point coordinates.');
                verts[k / 2 + i] = p[i];
                min[i] = Math.min(min[i], p[i] + centre[i]);
                max[i] = Math.max(max[i], p[i] + centre[i]);
                lo[i] = Math.min(lo[i], p[i] + centre[i]);
                hi[i] = Math.max(hi[i], p[i] + centre[i]);
              }
            }
            const { x, y, z, w } = part.color;
            shapes.push({ centre, verts, idx, min: lo, max: hi, rgba: [x, y, z, w] });
            transfer.push(verts.buffer, idx.buffer);
          } finally {
            geo.delete?.();
          }
        }
        if (!shapes.length) {
          skipped++;
          return;
        }
        items.push({
          id: n,
          source,
          type,
          name: value(o?.Name) || type,
          tag: value(o?.Tag),
          guid: value(o?.GlobalId),
          floor: storeys.get(n) || '',
          min,
          max,
          shapes,
        });
      } catch (e) {
        failure = e.message || 'Failed to decode a shape.';
      }
    });
    if (failure) throw Error(failure);
    if (!items.length) throw Error('No displayable elements in this IFC.');
    const partial = readData(id, items);
    return {
      data: { schema: api.GetModelSchema(id), items, meta, triangles, skipped, partial },
      transfer,
    };
  } finally {
    api.CloseModel(id);
  }
}
self.onmessage = async (ev) => {
  try {
    await ready;
    const limit = { objects: 25000, triangles: 2000000 };
    const list = [],
      all = [];
    for (const [i, buffer] of ev.data.entries()) {
      const result = read(buffer, i, limit);
      list.push(result.data);
      all.push(...result.transfer);
      limit.objects -= result.data.items.length;
      limit.triangles -= result.data.triangles;
    }
    self.postMessage({ list }, all);
  } catch (e) {
    self.postMessage({ error: e.message || 'The IFC reader could not open this file.' });
  }
};
