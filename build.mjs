import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const modules = path.resolve(process.env.BAYLAB_DEPS || 'node_modules');
const { build } = createRequire(import.meta.url)(path.join(modules, 'esbuild'));
const read = (f) => fs.readFileSync(f, 'utf8');
const asset = (f) => fs.readFileSync(path.join(modules, f)).toString('base64');
const packed = (value) => gzipSync(value, { level: 9 }).toString('base64');
async function bundle(file) {
  const { outputFiles } = await build({
    entryPoints: ['src/' + file],
    bundle: true,
    minify: true,
    write: false,
    platform: 'browser',
    target: 'es2022',
    format: 'iife',
    nodePaths: [modules],
    legalComments: 'none',
  });
  return outputFiles[0].text;
}
const worker = (await bundle('ifc-worker.mjs')).replace('BAYLAB_IFC_WASM', () =>
  asset('web-ifc/web-ifc.wasm'),
);
const models = fs.existsSync('models/embed.json')
  ? JSON.parse(read('models/embed.json')).map(({ path, ...data }) => ({
      ...data,
      file: path,
      content: packed(fs.readFileSync('models/' + path)),
    }))
  : [];
if (fs.existsSync('models/Faculty-Civil.ifc') && fs.existsSync('models/Faculty-Services.ifc')) {
  const names = ['Faculty-Civil.ifc', 'Faculty-Services.ifc'];
  models.push({
    id: 'building',
    name: 'Eight storeys · Civil + services',
    names,
    parts: names.map((f) => packed(fs.readFileSync('models/' + f))),
  });
}
const packs = ['West', 'East', 'Core'].map((id) =>
  fs.readFileSync('issues/' + id + '-review.bcfzip').toString('base64'),
);
const code = (await bundle('app.mjs'))
  .replace('BAYLAB_WORKER_GZIP', () => packed(worker))
  .replace('"BAYLAB_MODELS"', () => JSON.stringify(models))
  .replace('"BAYLAB_TOPICS"', () => JSON.stringify(packs));
const ifcSource =
  'web-ifc 0.0.81 source under MPL 2.0\nhttps://github.com/ThatOpen/engine_web-ifc/tree/43189a7d65cd6e471d3fb674939dd1844ee46ac6';
const licenses =
  ifcSource +
  '\n\n' +
  ['three', 'lucide', '@fontsource-variable/inter', '@fontsource/ibm-plex-mono', 'fflate', 'web-ifc']
    .map(
      (pkg) => pkg + '\n' + read(path.join(modules, pkg, pkg === 'web-ifc' ? 'LICENSE.md' : 'LICENSE')),
    )
    .join('\n');
const style = read('src/style.css')
  .replace('INTERDATA', asset('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'))
  .replace('MONODATA', asset('@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2'));
let output = read('src/template.html')
  .replace('/*STYLE*/', () => style)
  .replace('/*CODE*/', () => code.replace(/<\/script/gi, '<\\/script'))
  .replace('</html>', () => '<!--\n' + licenses.replaceAll('--', '- -') + '\n-->\n</html>');
fs.writeFileSync('BayLab.html', output);
console.log(
  'Built offline BayLab.html',
  Buffer.byteLength(output),
  'bytes,',
  models.length,
  'embedded models',
);

const fonts =
  '@font-face{font-family:Inter;font-style:normal;font-weight:100 900;src:url(data:font/woff2;base64,' +
  asset('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2') +
  ") format('woff2')}@font-face{font-family:Mono;font-style:normal;font-weight:500;src:url(data:font/woff2;base64," +
  asset('@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2') +
  ") format('woff2')}";
const fontNotes = ['@fontsource-variable/inter', '@fontsource/ibm-plex-mono']
  .map((pkg) => read(path.join(modules, pkg, 'LICENSE')))
  .join('\n');
const studyPage = (s) =>
  s
    .replace('/*FONTS*/', () => fonts)
    .replace('</html>', () => '<!--\n' + fontNotes.replaceAll('--', '- -') + '\n-->\n</html>');
const shade = await bundle('shade-app.mjs');
fs.mkdirSync('learning', { recursive: true });
fs.writeFileSync(
  'learning/South-shade.html',
  studyPage(read('src/shade.html')).replace('/*SHADE*/', () => shade),
);

import { makeStart } from './tools/start.mjs';
const script = await bundle('start.mjs');
const logo = read('src/template.html').match(
  /<svg role="img" aria-label="BayLab mark"[^>]*>.*?<\/svg>/s,
)[0];
let home = makeStart(read('src/start.html'), logo);
// Refresh cached media and ZIPs when their content changes, keeping the
// original filenames for offline playback and links in the learning guide.
for (const file of new Set(home.match(/(?:learning|downloads)\/[\w./-]+\.(?:mp4|png|zip)\b/g))) {
  const version = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
  home = home.replaceAll(file, file + '?v=' + version);
}
// Keep the public project URL and the offline entry point in sync.
const landingPage = studyPage(home).replace('/*START*/', () => script);
for (const entry of ['index.html', 'START-HERE.html']) fs.writeFileSync(entry, landingPage);
