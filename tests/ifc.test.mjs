// Run with node --test tests/ifc.test.mjs from MVP. No packages required.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { all, defaults } from '../src/core.mjs';
import '../src/ifc.js';

for (const [name, inputs] of [
  ['default geometry', defaults],
  ['minimum bend offsets', { ...defaults, drop: defaults.ductH, shift: defaults.ductW }],
]) {
  test('IFC4 exports all three routes at ' + name, () => {
    for (const { model } of all(inputs)) {
      const text = globalThis.exportIFC(model);
      assert.ok(text.startsWith('ISO-10303-21;\nHEADER;'));
      assert.ok(text.endsWith('ENDSEC;\nEND-ISO-10303-21;\n'));
      assert.ok(text.includes("FILE_SCHEMA(('IFC4'));"));
      assert.ok(text.includes('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)'));
      assert.doesNotMatch(text, /undefined|NaN|Infinity/);
      const lines = text.split('\n').filter((s) => s.startsWith('#'));
      const count = (type) => lines.filter((s) => s.includes('=' + type + '(')).length;
      const entityIds = new Set(lines.map((line) => line.split('=')[0]));
      assert.equal(entityIds.size, lines.length);
      for (const ref of text.match(/#\d+/g)) assert.ok(entityIds.has(ref), 'Dangling ' + ref);
      const guids = [...text.matchAll(/='?IFC\w+\('([0-3][\w$]{21})'/g)].map((m) => m[1]);
      assert.ok(guids.length > 0);
      assert.equal(new Set(guids).size, guids.length);
      assert.equal(count('IFCBEAM'), 3);
      assert.equal(count('IFCSLAB'), 2);
      const legs = model.routes[0].points.length - 1;
      assert.equal(count('IFCDUCTSEGMENT'), legs);
      assert.equal(count('IFCPIPESEGMENT'), legs);
      assert.equal(count('IFCFACETEDBREP'), legs === 1 ? 0 : 2 * legs);
      assert.equal(count('IFCPROPERTYSET'), model.boxes.length + 2 * legs);
      const lengths = [...text.matchAll(/'CentrelineLength',\$,IFCLENGTHMEASURE\(([-.\d]+)\)/g)].map(
        (m) => Number(m[1]),
      );
      const expected = model.routes.flatMap((r) =>
        r.points.slice(1).map((p, i) => Math.hypot(...p.map((v, j) => v - r.points[i][j]))),
      );
      assert.deepEqual(lengths, expected);
    }
  });
}

test('STEP text escapes and invalid geometry', () => {
  const { model } = all(defaults)[0];
  const text = globalThis.exportIFC({ ...model, name: "Bay 'A' 梁" });
  assert.ok(text.includes("Bay ''A'' \\X2\\6881\\X0\\"));
  const route = model.routes[0];
  const bad = {
    ...route,
    points: [
      [0, 0, 3000],
      [1000, 100, 3000],
    ],
  };
  assert.throws(() => globalThis.exportIFC({ ...model, routes: [bad] }), /Non-orthogonal/);
});
