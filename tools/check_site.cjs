// Check the hosted edition in a clean Chrome profile. Supply a local HTTP
// preview URL as the first argument to exercise the same flow before release.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const url = new URL(process.argv[2] || 'https://jovenqvq.github.io/BayLab-Studio/');
const repo = 'https://github.com/JovenQvQ/BayLab-Studio/';
const folder = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'baylab-hosted-'));

(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    console.log('Check', url.href, 'Screenshots and downloads', folder);
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
    context.setDefaultTimeout(40000);
    const errors = [];
    context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
    context.on('response', (r) => {
      if (r.status() >= 400) errors.push([r.status(), r.url()]);
    });
    const page = await context.newPage();
    const open = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    assert.equal(open.status(), 200);
    await page.waitForFunction(() => document.getElementById('film').readyState >= 1);
    assert.equal(await page.locator('#film').evaluate((v) => v.duration), 172);
    assert.equal(await page.locator('.tape button').count(), 10);
    await page.click('#play');
    await page.waitForFunction(() => document.getElementById('film').currentTime > 1);
    await page.click('#cc');
    await page.locator('#cc[aria-pressed=true]').waitFor();
    await page.locator('.tape button').nth(3).click();
    await page.waitForFunction(() => document.getElementById('film').currentTime > 40.6);
    await page.locator('#film').evaluate((el) => el.pause());
    console.log('Played, enabled captions and sought to', await page.innerText('#now'));
    await page.click('.kitJump');
    await page.waitForFunction(() => location.hash === '#revit');
    const targets = await page.locator('a[href]').evaluateAll((as) => as.map((a) => a.href));
    const docs = [
      'README.md',
      'learning/Transfer.md',
      'learning/Rebuild.md',
      'learning/Checks.md',
      'revit/README.md',
    ];
    assert.deepEqual(
      targets.filter((s) => s.endsWith('.md')).sort(),
      docs.map((d) => repo + 'blob/main/' + d).sort(),
    );
    assert.ok(targets.includes(repo + 'archive/refs/heads/main.zip'));
    for (const id of ['#kitDownload', '#bundles a[download]']) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator(id).first().click(),
      ]);
      const name = download.suggestedFilename();
      assert.ok(['BayLab-Revit-2026.zip', 'BayLab-IFC-CAD.zip'].includes(name));
      const dest = path.join(folder, name);
      await download.saveAs(dest);
      assert.ok(
        fs.readFileSync(dest).equals(fs.readFileSync(path.join(root, 'downloads', name))),
        name,
      );
      console.log('Archive matches', name);
    }
    for (const width of [1440, 1024, 960, 855, 768, 425, 375, 320]) {
      await page.setViewportSize({ width, height: 930 });
      await page.locator('#revit').evaluate((e) => e.scrollIntoView({ behavior: 'instant' }));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if ([1440, 375, 320].includes(width))
        await page.screenshot({ path: path.join(folder, 'kit-' + width + '.png') });
    }
    await page.click('#kitGuide');
    await page.locator('#first').waitFor();
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 930 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (width === 320 || width === 1440)
        await page.screenshot({ path: path.join(folder, 'setup-' + width + '.png') });
    }
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    const [lab] = await Promise.all([context.waitForEvent('page'), page.click('#begin')]);
    await lab.fill('#prediction', '2,780 mm');
    await lab.click('#answerForm button');
    await page.waitForFunction(() => document.getElementById('begin').hash === '#lesson-2');
    await lab.click('#try');
    await lab.click('[data-v="3d"]');
    await lab.locator('#space canvas').waitFor();
    await lab.click('#export');
    const [transfer] = await Promise.all([
      lab.waitForEvent('download'),
      lab.click('[data-out=revit]'),
    ]);
    const trial = path.join(folder, 'trial.revit.json');
    await transfer.saveAs(trial);
    const model = JSON.parse(fs.readFileSync(trial, 'utf8'));
    assert.equal(model.schema, 'BayLab.Revit/1');
    assert.equal(model.units, 'mm');
    assert.ok(model.items.length >= 7);
    await lab.goto(new URL('BayLab.html#building', url).href);
    await lab.waitForFunction(() =>
      document.getElementById('ifcStats').textContent.includes('3,015'),
    );
    console.log(
      'Revit trial',
      model.items.length,
      'parts. Building',
      await lab.innerText('#ifcStats'),
    );
    await lab.goto(new URL('BayLab.html#issues', url).href);
    await lab.waitForFunction(() =>
      document.getElementById('topicMessage').textContent.includes('1 possible overlap'),
    );
    await lab.click('#showRevision');
    await lab.waitForFunction(() =>
      document.getElementById('topicMessage').textContent.includes('0 possible overlaps'),
    );
    await lab.goto(new URL('learning/South-shade.html', url).href);
    await lab.waitForFunction(() => document.getElementById('fraction').textContent === '45.2%');
    assert.deepEqual(errors, []);
    console.log('Hosted edition passed');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
