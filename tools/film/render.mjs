// Render a contact sequence, clean teaching plates or the full subtitled MP4.
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
const here = fileURLToPath(new URL('.', import.meta.url));
const base = path.resolve(here, '../..');
const dep = process.env.BAYLAB_DEPS || path.join(base, 'node_modules');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { buildSync } = require(path.join(dep, 'esbuild'));
const [folder, action = 'test', ...keys] = process.argv.slice(2);
const dir = path.resolve(folder);
const file = (...p) => path.join(dir, ...p);
const parser = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const timeline = parser(here + 'timeline.json');
const frames = file('frames');
fs.mkdirSync(frames, { recursive: true });
const bundle = buildSync({
  entryPoints: [here + 'stage.mjs'],
  bundle: true,
  nodePaths: [dep],
  target: 'chrome120',
  write: false,
}).outputFiles[0].text;
const inter = fs
  .readFileSync(path.join(dep, '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'))
  .toString('base64');
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const start = Date.now();
let encoder = null;
try {
  page.on('console', (msg) => {
    if (!msg.text().includes('ReadPixels')) console.log(msg.type(), msg.text().slice(0, 250));
  });
  page.on('pageerror', (err) => console.error(err.message));
  await page.setContent(
    '<style>@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,' +
      inter +
      ') format("woff2")}</style>',
  );
  await page.addScriptTag({ content: bundle });
  console.log(
    await page.evaluate(
      async (a) => {
        await document.fonts.load('600 30px Inter');
        return window.film.prepare(...a);
      },
      [parser(file('mesh.json')), timeline],
    ),
  );
  const grab = async (i, t, raw = false) =>
    Buffer.from(await page.evaluate((a) => window.film.render(...a), [i, t, raw]), 'base64');
  if (action === 'test' || action === 'stills') {
    let scenes = [
      [0, 3],
      [0, 8.8],
      [0, 11.5],
      [1, 2],
      [1, 5],
      [1, 9],
      [1, 12],
      [2, 1],
      [2, 5],
      [3, 4],
      [3, 8],
      [3, 12],
      [4, 3],
      [4, 9],
      [4, 14],
      [5, 3],
      [5, 8],
      [5, 14],
      [6, 4],
      [6, 9],
      [6, 14],
      [7, 4],
      [7, 13],
      [8, 2],
      [8, 6],
      [8, 13],
      [9, 4],
      [9, 9],
      [9, 15],
    ];
    const raw = action === 'stills';
    if (raw)
      scenes = [
        [0, 4],
        [0, 9],
        [1, 2],
        [1, 9],
        [2, 1],
        [3, 4],
        [4, 3],
        [5, 7],
        [6, 13],
        [7, 11],
        [8, 3],
        [9, 2],
        [9, 16],
        ...[10, 11, 12, 13, 14, 15, 16].map((i) => [i, 0.4]),
      ];
    if (keys.length) scenes = keys.map((k) => k.split('-').map(Number));
    for (const [i, t] of scenes) {
      const b = await grab(i, t, raw);
      fs.writeFileSync(
        path.join(frames, (raw ? 'still' : 'shot') + i + '-' + t + (raw ? '.png' : '.jpg')),
        b,
      );
      console.log(i, t, Math.round(b.length / 1024) + ' kB', Date.now() - start);
    }
  } else {
    const ffmpeg = process.env.FFMPEG || 'ffmpeg',
      fps = 24;
    const chapters = keys.length ? keys.map(Number) : timeline.map((_, i) => i);
    for (const i of chapters) {
      const count = Math.round(timeline[i][0] * fps);
      const name = file('chapter-' + i + '.mp4');
      encoder = spawn(
        ffmpeg,
        [
          '-nostdin',
          '-v',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-c:v',
          'mjpeg',
          '-framerate',
          String(fps),
          '-i',
          '-',
          '-an',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-preset',
          'fast',
          '-crf',
          '16',
          '-maxrate',
          '12M',
          '-bufsize',
          '20M',
          '-g',
          '48',
          '-threads',
          '4',
          name,
        ],
        { stdio: ['pipe', 'ignore', 'inherit'] },
      );
      const ended = once(encoder, 'close');
      for (let k = 0; k < count; k++) {
        if (!encoder.stdin.write(await grab(i, k / fps))) await once(encoder.stdin, 'drain');
        if (k % 120 === 0)
          console.log('Chapter', i, k, '/', count, Math.round((Date.now() - start) / 1000) + ' s');
      }
      encoder.stdin.end();
      const [code] = await ended;
      if (code) throw Error('Encoder exited with ' + code);
      encoder = null;
    }
  }
} finally {
  encoder?.kill();
  await browser.close();
}
