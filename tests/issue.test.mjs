import test from 'node:test';
import assert from 'node:assert/strict';
import { issueFiles } from '../src/issue.mjs';
const beam = { guid: '3BayLab02W00000000B_01', tag: 'B-01 <A>', source: 0 };
const item = { guid: '3BayLab02W0000SD_04_01', tag: 'SD-04-01 & B', source: 1 };
const pair = { b: beam, svc: item, depth: [4800, 300, 250] };
const view = {
  eye: [6, 13, 4],
  dir: [0, -1, 0],
  up: [0, 0, 1],
  scale: 3.5,
  png: Uint8Array.from([137, 80, 78, 71]),
};
test('issue files preserve two element IDs, external file names and a metric camera', () => {
  const files = issueFiles(
    pair,
    ['folder/Shell.ifc', 'Services.ifc'],
    view,
    'A & B < 60. Do not close.',
  );
  const read = (s) => new TextDecoder().decode(files[Object.keys(files).find((k) => k.endsWith(s))]);
  assert.equal(Object.keys(files).length, 4);
  assert.match(read('bcf.version'), /VersionId="2.1"/);
  assert.match(read('markup.bcf'), /Shell.ifc.*Services.ifc/);
  assert.doesNotMatch(read('markup.bcf'), /folder\/|<A>/);
  assert.match(read('markup.bcf'), /A &amp; B &lt; 60/);
  const xml = read('viewpoint.bcfv');
  assert.match(xml, /DefaultVisibility="false"/);
  for (const o of [beam, item]) assert.equal(xml.split(o.guid).length - 1, 2);
  assert.match(xml, /<ViewToWorldScale>3.500000000/);
});
test('reject ambiguous IDs, non-finite coordinates and missing source labels', () => {
  assert.throws(() => issueFiles({ ...pair, svc: beam }, ['1', '2'], view));
  assert.throws(() => issueFiles(pair, ['1'], view));
  assert.throws(() => issueFiles(pair, ['1', '2'], { ...view, scale: 0 }));
  assert.throws(() => issueFiles(pair, ['1', '2'], { ...view, eye: [NaN, 0, 1] }));
});
