// Revit 2026 teaching exchange. Match IFC identities and the actual mitres,
// while also keeping independent run axes for native Revit MEP editing.
import { tagGuid } from './exchange.mjs';
import { add, segments } from './solids.mjs';

const styles = {
  slab: ['IfcSlab', 'd9e0e3'],
  beam: ['IfcBeam', '516d87'],
  duct: ['IfcDuctSegment', '119d97'],
  pipe: ['IfcPipeSegment', 'ed6538'],
};
export function revitModel(p, s) {
  const bay = p.depth === 980 && p.spine === 800 ? 'east' : 'west';
  const base = (tag, kind, level = 0) => {
    const [type, color] = styles[kind];
    return { tag, guid: tagGuid(tag, bay), type, color, level, title: tag };
  };
  const items = s.model.boxes.map(({ id, kind, min, max }) => ({
    ...base(id, kind, kind === 'slab' ? max[2] : 0),
    boxes: [[...min, ...max]],
  }));
  for (const route of s.model.routes) {
    for (const seg of segments(route)) {
      items.push({
        ...base(seg.tag, route.kind),
        system: route.kind === 'duct' ? 'Smoke extract' : 'Hydrant main',
        axis: [...seg.start, ...add(seg.start, seg.d, seg.length), route.width, route.height],
        // On a drop the duct width stays across the corridor (Y), unlike
        // the building's vertical risers, whose width is measured along X.
        ...(seg.d[2] && seg.u[1] && route.kind === 'duct' ? { widthAlongY: true } : {}),
        ...(!seg.mitre && route.kind === 'pipe'
          ? { cylinder: [...seg.start, ...add(seg.start, seg.d, seg.length), route.width / 2] }
          : { mesh: { v: seg.vertices.map((q) => add(seg.start, q)), f: seg.faces } }),
      });
    }
  }
  return {
    schema: 'BayLab.Revit/1',
    units: 'mm',
    model: 'Local bay / ' + s.model.name + ' / ' + s.spec.join(', ') + ' mm',
    items,
  };
}
