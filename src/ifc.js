import { segments } from './solids.mjs';
// IFC4 STEP writer. Local coordinates, profile dimensions and lengths are in mm.
(function () {
  'use strict';

  const types = {
    beam: ['IFCBEAM', 'BEAM', 0x8b9eb6],
    column: ['IFCCOLUMN', 'COLUMN', 0x95a8be],
    slab: ['IFCSLAB', 'FLOOR', 0xd6dfe6],
    wall: ['IFCWALL', 'NOTDEFINED', 0xd6dfe6],
    pipe: ['IFCPIPESEGMENT', 'RIGIDSEGMENT', 0xf26c44],
    duct: ['IFCDUCTSEGMENT', 'RIGIDSEGMENT', 0x159795],
  };
  const X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1];
  const vector = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  const positive = (x) => Number.isFinite(x) && x > 0;

  function quoted(value) {
    // STEP uses doubled apostrophes and ISO 10303-21 escapes outside basic ASCII.
    const text = Array.from(String(value), (ch) => {
      if (ch === "'") return "''";
      if (ch === '\\') return '\\\\';
      const n = ch.codePointAt(0);
      if (n >= 32 && n <= 126) return ch;
      const digits = n > 65535 ? 8 : 4;
      return '\\X' + digits / 2 + '\\' + n.toString(16).toUpperCase().padStart(digits, '0') + '\\X0\\';
    }).join('');
    return "'" + text + "'";
  }
  function real(n) {
    if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw new Error('Invalid IFC coordinate or size');
    return n.toFixed(6).replace(/0+$/, '');
  }
  function makeGuidGenerator() {
    // A fresh file namespace and a monotonic suffix keep every IfcRoot unique.
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    const bytes = new Uint8Array(17);
    if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; ++i) bytes[i] = Math.floor(Math.random() * 256);
    const prefix = Array.from(bytes, (b, i) => chars[b & (i === 0 ? 3 : 63)]).join('');
    let serial = 0;
    return () => {
      const id = ++serial;
      return quoted(prefix + [24, 18, 12, 6, 0].map((k) => chars[(id >>> k) & 63]).join(''));
    };
  }

  function exportIFC(model, study = null) {
    const entities = [],
      products = [],
      styles = {},
      guid = makeGuidGenerator();
    const emit = (type, ...args) => {
      const id = '#' + (entities.length + 1);
      entities.push(id + '=' + type + '(' + args.join(',') + ');');
      return id;
    };
    const refs = (items) => '(' + items.join(',') + ')';
    const point = (p) => emit('IFCCARTESIANPOINT', refs(p.map(real)));
    const direction = (d) => emit('IFCDIRECTION', refs(d.map(real)));
    const axes = (p, z = Z, x = X) => emit('IFCAXIS2PLACEMENT3D', point(p), direction(z), direction(x));
    const origin = axes([0, 0, 0]);
    const up = direction(Z);
    const ctx = emit('IFCGEOMETRICREPRESENTATIONCONTEXT', '$', "'Model'", 3, '0.00001', origin, '$');
    const body = emit(
      'IFCGEOMETRICREPRESENTATIONSUBCONTEXT',
      "'Body'",
      "'Model'",
      '*',
      '*',
      '*',
      '*',
      ctx,
      '$',
      '.MODEL_VIEW.',
      '$',
    );
    const units = emit(
      'IFCUNITASSIGNMENT',
      refs([
        emit('IFCSIUNIT', '*', '.LENGTHUNIT.', '.MILLI.', '.METRE.'),
        emit('IFCSIUNIT', '*', '.AREAUNIT.', '$', '.SQUARE_METRE.'),
        emit('IFCSIUNIT', '*', '.VOLUMEUNIT.', '$', '.CUBIC_METRE.'),
        emit('IFCSIUNIT', '*', '.PLANEANGLEUNIT.', '$', '.RADIAN.'),
      ]),
    );
    const label = quoted('Illustrative corridor study | ' + (model.name || 'Design option'));
    const note = quoted(
      'Synthetic geometry. Local datum. Nominal service envelopes only. No detailed fittings or supports.',
    );
    const project = emit(
      'IFCPROJECT',
      guid(),
      '$',
      label,
      note,
      '$',
      '$',
      "'Concept'",
      refs([ctx]),
      units,
    );
    const sitePosition = emit('IFCLOCALPLACEMENT', '$', origin);
    const site = emit(
      'IFCSITE',
      guid(),
      '$',
      "'Illustrative site'",
      '$',
      '$',
      sitePosition,
      '$',
      '$',
      '.ELEMENT.',
      '$',
      '$',
      '$',
      '$',
      '$',
    );
    const buildingPosition = emit('IFCLOCALPLACEMENT', sitePosition, origin);
    const building = emit(
      'IFCBUILDING',
      guid(),
      '$',
      "'Faculty building sample'",
      '$',
      '$',
      buildingPosition,
      '$',
      '$',
      '.ELEMENT.',
      '$',
      '$',
      '$',
    );
    const storeyPosition = emit('IFCLOCALPLACEMENT', buildingPosition, origin);
    const storey = emit(
      'IFCBUILDINGSTOREY',
      guid(),
      '$',
      "'Level 04 corridor'",
      "'Local floor datum'",
      '$',
      storeyPosition,
      '$',
      '$',
      '.ELEMENT.',
      '0.',
    );
    for (const [parent, child] of [
      [project, site],
      [site, building],
      [building, storey],
    ]) {
      emit('IFCRELAGGREGATES', guid(), '$', '$', '$', parent, refs([child]));
    }

    function product(kind, tag, pos, solid, repr, properties) {
      const [entity, subtype, rgb] = types[kind];
      if (!styles[kind]) {
        const colour = emit(
          'IFCCOLOURRGB',
          '$',
          ...[16, 8, 0].map((shift) => real(((rgb >> shift) & 255) / 255)),
        );
        const shade = emit('IFCSURFACESTYLESHADING', colour, '0.');
        styles[kind] = emit('IFCSURFACESTYLE', quoted(kind), '.BOTH.', refs([shade]));
      }
      emit('IFCSTYLEDITEM', solid, refs([styles[kind]]), '$');
      const shape = emit('IFCSHAPEREPRESENTATION', body, "'Body'", quoted(repr), refs([solid]));
      const representation = emit('IFCPRODUCTDEFINITIONSHAPE', '$', '$', refs([shape]));
      const placement = emit('IFCLOCALPLACEMENT', storeyPosition, axes(pos));
      const identity = study?.ids?.[tag];
      if (identity && !/^[0-3][0-9A-Za-z_$]{21}$/.test(identity)) throw Error('Invalid GlobalId');
      const item = emit(
        entity,
        identity ? quoted(identity) : guid(),
        '$',
        quoted(tag),
        '$',
        '$',
        placement,
        representation,
        quoted(tag),
        '.' + subtype + '.',
      );
      products.push(item);
      // Store the editable inputs in the model along with the measured geometry.
      // Imports check the actual element bounds before offering to restore the inputs.
      if (study && tag === 'B-01') properties.BayLabStudy = JSON.stringify(study.state);
      const values = Object.entries(properties).map(([key, val]) => {
        const typed =
          key === 'BayLabStudy'
            ? 'IFCTEXT(' + quoted(val) + ')'
            : typeof val === 'number'
              ? 'IFCLENGTHMEASURE(' + real(val) + ')'
              : 'IFCLABEL(' + quoted(val) + ')';
        return emit('IFCPROPERTYSINGLEVALUE', quoted(key), '$', typed, '$');
      });
      const data = emit('IFCPROPERTYSET', guid(), '$', "'CorridorStudy'", note, refs(values));
      emit('IFCRELDEFINESBYPROPERTIES', guid(), '$', '$', '$', refs([item]), data);
    }
    const origin2 = emit('IFCAXIS2PLACEMENT2D', point([0, 0]), direction([1, 0]));
    function prism(width, height, length, z = Z, x = X) {
      const profile =
        height === null
          ? emit('IFCCIRCLEPROFILEDEF', '.AREA.', '$', origin2, real(width / 2))
          : emit('IFCRECTANGLEPROFILEDEF', '.AREA.', '$', origin2, real(width), real(height));
      return emit('IFCEXTRUDEDAREASOLID', profile, axes([0, 0, 0], z, x), up, real(length));
    }

    function mitredRun(vertices, loops) {
      const pts = vertices.map(point);
      const faces = loops.map((order) => {
        const loop = emit('IFCPOLYLOOP', refs(order.map((j) => pts[j])));
        const bound = emit('IFCFACEOUTERBOUND', loop, '.T.');
        return emit('IFCFACE', refs([bound]));
      });
      return emit('IFCFACETEDBREP', emit('IFCCLOSEDSHELL', refs(faces)));
    }
    for (const { kind, id, min, max } of model.boxes) {
      if (!['beam', 'column', 'slab', 'wall'].includes(kind) || !vector(min) || !vector(max))
        throw new Error('Invalid box ' + id);
      const size = max.map((n, k) => n - min[k]);
      if (!size.every(positive)) throw new Error('Nonpositive box size ' + id);
      const [x, y, z] = size;
      product(kind, id, [min[0] + x / 2, min[1] + y / 2, min[2]], prism(x, y, z), 'SweptSolid', {
        SourceID: String(id),
        SizeX: x,
        SizeY: y,
        SizeZ: z,
      });
    }
    for (const { kind, id, points, width, height } of model.routes) {
      if (
        !['pipe', 'duct'].includes(kind) ||
        !positive(width) ||
        !positive(height) ||
        !points.every(vector)
      )
        throw new Error('Invalid route ' + id);
      segments({ kind, id, points, width, height }).forEach(
        ({ tag, start, d, u, length, mitre, vertices, faces }) => {
          const solid = mitre
            ? mitredRun(vertices, faces)
            : prism(width, kind === 'pipe' ? null : height, length, d, u);
          const size = kind === 'pipe' ? { OuterDiameter: width } : { Width: width, Height: height };
          product(kind, tag, start, solid, mitre ? 'Brep' : 'SweptSolid', {
            RouteID: String(id),
            CentrelineLength: length,
            ...size,
          });
        },
      );
    }
    if (products.length)
      emit('IFCRELCONTAINEDINSPATIALSTRUCTURE', guid(), '$', '$', '$', refs(products), storey);
    return [
      'ISO-10303-21;',
      'HEADER;',
      "FILE_DESCRIPTION(('Illustrative corridor geometry for design comparison'),'2;1');",
      "FILE_NAME('corridor.ifc'," +
        quoted(new Date().toISOString().slice(0, 19)) +
        ",('Corridor study'),('Educational use'),'Corridor IFC4 exporter','Corridor prototype','');",
      "FILE_SCHEMA(('IFC4'));",
      'ENDSEC;',
      'DATA;',
      ...entities,
      'ENDSEC;',
      'END-ISO-10303-21;',
      '',
    ].join('\n');
  }
  globalThis.exportIFC = exportIFC;
})();
