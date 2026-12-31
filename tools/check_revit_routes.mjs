// Exercise the same inputs through the JS exporter, .NET add-in reader and
// independent IFC readback. Every generated file stays in a temporary folder.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { review, east, domain } from '../src/search.mjs';
import { exportModel } from '../src/exchange.mjs';
import { study, fields, validate } from '../src/core.mjs';
import { revitModel } from '../src/revit.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'baylab-routes-'));
const spans = join(folder, 'bounds');
let count = 0,
  samples = 0;
const results = new Set();

function run(p, spec, audit) {
  const s = study(p, 3, spec);
  const name = join(folder, 'trial_' + String(++count).padStart(4, '0'));
  writeFileSync(name + '.revit.json', JSON.stringify(revitModel(p, s)));
  results.add(s.status);
  if (audit) {
    writeFileSync(name + '.ifc', exportModel(p, s));
    samples++;
  }
}

// Fixed seed keeps the sample of edited dimensions repeatable.
let seed = 888;
function sample(values) {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return values[Math.floor((values.length * seed) / 4294967296)];
}
try {
  for (const p of [review, east]) {
    // Sweep the two services independently, including the shortest turn.
    for (let k = 0; k < 2; k++)
      for (const v of domain(p, k)) {
        run(
          p,
          k === 0 ? [v, 0] : [0, v],
          v % 200 === 0 || Math.abs(v) === (k ? p.pipeD : p.ductH) || v === p.ductW,
        );
      }
  }
  for (let j = 0; j < 712; j++) {
    const p = {};
    for (const [name, [, , lo, hi, step]] of Object.entries(fields)) {
      p[name] =
        j < 2
          ? j === 0
            ? lo
            : hi
          : sample(
              Array.from({ length: 1 + Math.floor((hi - lo) / step) }, (_, k) => lo + k * step),
            );
    }
    p.drop = Math.max(p.drop, p.ductH, p.pipeD);
    p.shift = Math.max(p.shift, p.ductW);
    const pair =
      j % 7 === 0
        ? [p.ductW, p.pipeD]
        : j % 7 === 1
          ? [-p.ductH, -p.pipeD]
          : [0, 1].map((k) => sample(domain(p, k)));
    run(validate(p), pair, j < 16 || j % 16 === 0);
  }
  assert.equal(count, 1300);
  assert.equal(samples, 104);
  for (const status of [
    'Fits',
    'Bends tight',
    'Too low',
    '1 clash',
    'Gap short',
    'Reserve short',
  ]) {
    assert.ok(results.has(status), status);
  }
  const options = { cwd: root, stdio: 'inherit' };
  execFileSync(
    'dotnet',
    ['run', '--project', 'revit/Check', '--', '--inspect', folder, spans],
    options,
  );
  execFileSync(
    process.env.PYTHON || 'python',
    ['revit/verify_models.py', folder, spans, '--trials'],
    options,
  );
} finally {
  rmSync(folder, { recursive: true, force: true });
}
