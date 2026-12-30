// Create the two teaching states that are shown only in the film.
import { writeFileSync, mkdirSync } from 'node:fs';
import { review, east, explore, resultFor } from '../../src/search.mjs';
import { study } from '../../src/core.mjs';
import { exportModel } from '../../src/exchange.mjs';
const dir = process.argv[2];
if (!dir) throw Error('Pass a scratch directory.');
mkdirSync(dir, { recursive: true });
for (const [name, p, s] of [
  ['West-drop', review, study(review, 1)],
  ['East-copy', east, resultFor(east, explore(review).picks.cost)],
]) {
  console.log(name, s.spec, s.clashes, s.headroom, s.gap);
  writeFileSync(dir + '/' + name + '.ifc', exportModel(p, s, name));
}
