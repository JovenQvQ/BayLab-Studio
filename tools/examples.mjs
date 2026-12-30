// Regenerate every corridor study and its model from the same checked values.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, study } from '../src/core.mjs';
import { challenge } from '../src/challenge.mjs';
import { review, east, explore, fixedCase } from '../src/search.mjs';
import { exportModel, studyCsv, checkCsv, saveState, searchCsv } from '../src/exchange.mjs';
import { segments } from '../src/solids.mjs';
import { section, plan } from '../src/draw.mjs';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
for (const dir of ['models', 'studies', 'drawings', 'quantities'])
  fs.mkdirSync(dir, { recursive: true });
const put = (file, text) => fs.writeFileSync(file, text);
const json = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');
json('studies/Practice-challenge.json', saveState(challenge, study(challenge, 3, [620, 620])));
const embed = [];
const repeated = fixedCase.robust;
for (const [name, p] of [
  ['West', review],
  ['East', east],
]) {
  const scan = explore(p);
  const chosen = scan.picks.cost;
  const winner = study(p, 3, [chosen.d, chosen.f]),
    shared = study(p, 3, [repeated.d, repeated.f]);
  json('studies/' + name + '-detail.json', {
    beam: shared.model.boxes[0],
    offsets: shared.spec,
    routes: shared.model.routes.map((r) => ({
      id: r.id,
      kind: r.kind,
      width: r.width,
      height: r.height,
      pieces: segments(r),
    })),
  });
  winner.label = 'Lowest cost';
  shared.label = 'Repeated detail';
  const cases = [
    ['before', 'Straight run', study(p, 0)],
    ['least-cost', 'Lowest cost', winner],
    ['shared', 'Repeated detail', shared],
  ];
  for (const [suffix, label, s] of cases) {
    const base = name + '-' + suffix;
    json('studies/' + base + '.json', saveState(p, s));
    put('models/' + base + '.ifc', exportModel(p, s, name.toLowerCase()));
    embed.push({ id: base, path: base + '.ifc', name: name + ' bay · ' + label });
    for (const [part, draw] of [
      ['section', section],
      ['plan', plan],
    ]) {
      const title =
        '<text x="16" y="21" font-size="13">' + name + ' / ' + label + ' / Sample only</text>';
      put('drawings/' + base + '-' + part + '.svg', draw(p, s).replace('</svg>', title + '</svg>'));
    }
  }
  put('quantities/' + name + '-routes.csv', studyCsv(p, [...all(p), winner, shared]));
  put('quantities/' + name + '-checks.csv', checkCsv(p, [...all(p), winner, shared]));
  put('quantities/' + name + '-feasible.csv', searchCsv(scan));
}
if (fs.existsSync('models/context.json'))
  embed.push(...JSON.parse(fs.readFileSync('models/context.json', 'utf8')));
json('models/embed.json', embed);
console.log('Updated ' + embed.length + ' studies and model references.');
