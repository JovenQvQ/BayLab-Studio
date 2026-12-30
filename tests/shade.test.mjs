import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { shadow, shadeStudy, firstDepth, shadeSection } from '../src/shade.mjs';
const pairs = JSON.parse(readFileSync(new URL('../quantities/Shade-pairs.json', import.meta.url)));
const pair = pairs.find((p) => p.window === '04-W-S02');

test('south overhangs match the priced IFC pairs', () => {
  assert.equal(pairs.length, 76);
  assert.equal(new Set(pairs.map((p) => p.shadeGuid)).size, 76);
  assert.deepEqual(shadeStudy(pairs, 800, 45), { area: 177.92, cost: 145894.4, gain: 0 });
  assert.deepEqual(shadeStudy(pairs, 900, 45), { area: 200.16, cost: 164131.2, gain: 18236.8 });
  assert.equal(shadow(pair, 800, 45).area, 3.12);
});
test('the opening head, canopy and sill bound the shadow', () => {
  assert.equal(Math.round(shadow(pair, 0, 45).depth), 73);
  assert.equal(Math.round(shadow(pair, 800, 45).depth), 813);
  assert.equal(shadow(pair, 1400, 75).percentage, 100);
  assert.equal(firstDepth(pair, 45, 50), 900);
  assert.equal(firstDepth(pair, 10, 50), null);
  assert.throws(() => shadow(pair, 800, 90));
  for (let angle = 5; angle <= 80; angle += 5) {
    let prev = 0;
    for (let p = 0; p <= 1400; p += 50) {
      const c = shadow(pair, p, angle);
      assert.ok(c.percentage >= prev && c.percentage <= 100);
      assert.doesNotMatch(shadeSection(pair, p, angle), /undefined|NaN|Infinity/);
      prev = c.percentage;
    }
  }
});
