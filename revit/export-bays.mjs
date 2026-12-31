// Generate the same Revit payloads as Export in BayLab.html.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readState } from '../src/exchange.mjs';
import { revitModel } from '../src/revit.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const directory = process.argv[2];
if (!directory) throw Error('Supply the output directory for the Revit examples.');
fs.mkdirSync(directory, { recursive: true });
for (const bay of ['West', 'East']) {
  for (const revision of ['before', 'least-cost', 'shared']) {
    const name = bay + '-' + revision;
    const file = path.join(root, 'studies', name + '.json');
    const { p, s } = readState(JSON.parse(fs.readFileSync(file, 'utf8')));
    fs.writeFileSync(
      path.join(directory, name + '.revit.json'),
      JSON.stringify(revitModel(p, s), null, 2) + '\n',
    );
  }
}
