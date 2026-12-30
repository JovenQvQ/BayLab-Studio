import { defaults, study, validate, offsets } from './core.mjs';
import { segments } from './solids.mjs';
import './ifc.js';

// Optional fields extend version 2 without changing the original sample files.
// A/B settings live in inputs. Keep the unselected C pair during comparisons.
export function saveState(p, s, independent) {
  return {
    version: 2,
    description: 'BayLab | synthetic corridor, mm and HKD',
    inputs: validate(p),
    route: s.idx,
    offsets: s.spec,
    ...(s.idx !== 3 && independent ? { independent: offsets(p, 3, independent) } : {}),
  };
}
export function readState(json) {
  if (
    !json ||
    ![1, 2].includes(json.version) ||
    ![0, 1, 2, 3].includes(json.route) ||
    (json.route === 3 && json.version === 1)
  )
    throw Error('Choose a BayLab v1 or v2 study.');
  const p = validate({
    ...json.inputs,
    ...(json.version === 1 ? { reserve: 0, spool: 0, under: 0 } : {}),
  });
  const spec = offsets(p, json.route, json.offsets);
  if (
    json.version === 2 &&
    json.route !== 3 &&
    json.offsets !== undefined &&
    (!Array.isArray(json.offsets) ||
      json.offsets.length !== 2 ||
      json.offsets.some((v, i) => v !== spec[i]))
  )
    throw Error('The saved offsets disagree with the selected route.');
  const independent =
    json.route === 3
      ? spec
      : json.version === 2 && json.independent !== undefined
        ? offsets(p, 3, json.independent)
        : null;
  return { p, s: study(p, json.route, spec), independent };
}
export function parts(model) {
  return model.boxes
    .map((o) => ({ tag: o.id, kind: o.kind, min: o.min, max: o.max }))
    .concat(
      model.routes.flatMap((r) =>
        segments(r).map(({ tag, min, max }) => ({ tag, kind: r.kind, min, max })),
      ),
    );
}
// Keep object IDs stable across revisions of the same educational bay.
export function tagGuid(tag, bay) {
  const code = tag.replaceAll('-', '_');
  if (!/^[0-9A-Za-z_]{1,12}$/.test(code)) throw Error('Unrecognised study tag.');
  return '3BayLab02' + (bay === 'east' ? 'E' : 'W') + code.padStart(12, '0');
}
export function exportModel(
  p,
  s,
  bay = p.depth === 980 && p.spine === 800 ? 'east' : 'west',
  independent,
) {
  const ids = Object.fromEntries(parts(s.model).map((o) => [o.tag, tagGuid(o.tag, bay)]));
  return globalThis.exportIFC(s.model, { state: saveState(p, s, independent), ids });
}
const IFCtypes = { beam: 'IFCBEAM', slab: 'IFCSLAB', pipe: 'IFCPIPESEGMENT', duct: 'IFCDUCTSEGMENT' };
export function restoreFromModel(meta, items) {
  if (!meta || meta.length > 16384) return null;
  const state = readState(JSON.parse(meta)),
    { s } = state,
    expected = parts(s.model);
  const byTag = new Map(items.map((o) => [o.tag, o]));
  if (items.length !== expected.length || byTag.size !== items.length)
    throw Error('Object count or tags differ.');
  for (const part of expected) {
    const item = byTag.get(part.tag);
    if (!item || item.type !== IFCtypes[part.kind])
      throw Error('Element does not match ' + part.tag + '.');
    for (const edge of ['min', 'max'])
      for (let i = 0; i < 3; i++) {
        if (!Number.isFinite(item[edge][i]) || Math.abs(part[edge][i] - item[edge][i]) > 1.1)
          throw Error('Extent does not match ' + part.tag + '.');
      }
  }
  return state;
}
export function csv(rows) {
  // Formula-like text imported from external models stays text in spreadsheets.
  const cell = (v) =>
    typeof v === 'string'
      ? '"' + (/^[\s]*[=+@-]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"'
      : v;
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export function studyCsv(p, rows) {
  return csv([
    [
      'Study',
      'Route',
      'Status',
      'Clashes',
      'Min gap mm or overlap',
      'Headroom mm',
      'Target mm',
      'Gap incl reserve mm',
      'Duct offset mm (+side / -down)',
      'Pipe offset mm (+side / -down)',
      'Duct m2',
      'Pipe m',
      'Duct elbows',
      'Pipe elbows',
      'Duct HKD/m2',
      'Pipe HKD/m',
      'Duct HKD/elbow',
      'Pipe HKD/elbow',
      'Duct HKD',
      'Pipe HKD',
      'Duct elbows HKD',
      'Pipe elbows HKD',
      'Scope HKD',
    ],
    ...rows.map((v) => [
      'Illustrative',
      v.label ?? ['Straight', 'Drop', 'Lanes', 'Independent'][v.idx],
      v.status,
      v.clashes,
      v.gap < 0 ? 'Overlap' : +v.gap.toFixed(4),
      v.headroom,
      p.target,
      v.required,
      ...v.spec,
      +v.area.toFixed(5),
      +v.pipe.toFixed(3),
      ...v.bends,
      p.ductRate,
      p.pipeRate,
      p.ductBend,
      p.pipeBend,
      ...v.items.map((m) => +m.toFixed(2)),
      v.cost,
    ]),
  ]);
}
export function checkCsv(p, rows) {
  return csv([
    ['Study', 'Route', 'Object', 'Against', 'Measured mm or overlap', 'Required mm', 'Finding'],
    ...rows.flatMap((v) => {
      const a = ['Illustrative', v.label ?? ['Straight', 'Drop', 'Lanes', 'Independent'][v.idx]];
      return [
        ...v.ranges.map((q) => [
          ...a,
          q.x,
          q.y,
          q.d < 0 ? 'Overlap' : +q.d.toFixed(5),
          v.required,
          q.issue,
        ]),
        [
          ...a,
          'Floor',
          v.control.join(' + '),
          v.headroom,
          p.target,
          v.headroom >= p.target ? 'Clear' : 'Too low',
        ],
        [
          ...a,
          'Turn',
          'Straight between bends',
          Number.isFinite(v.straight) ? v.straight : 'N/A',
          p.spool,
          v.straight >= p.spool ? 'Clear' : 'Bends tight',
        ],
      ];
    }),
  ]);
}
export function searchCsv(search) {
  return csv([
    [
      'Duct offset mm (+side / -down)',
      'Pipe offset mm (+side / -down)',
      'Headroom mm',
      'Minimum gap mm',
      'Cost HKD',
      'Cost / headroom frontier',
    ],
    ...search.candidates.map((c) => [
      c.d,
      c.f,
      c.headroom,
      +c.gap.toFixed(5),
      c.cost,
      search.frontier.includes(c) ? 'Yes' : '',
    ]),
  ]);
}
