const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const app = path.resolve(__dirname, '..');
const qaOut = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'baylab-qa-'));
console.log('Results directory', qaOut);
const url = require('node:url').pathToFileURL(app + '/BayLab.html').href;
(async () => {
  const b = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  const errors = [];
  try {
    const context = await b.newContext({
      viewport: { width: 1440, height: 990 },
      deviceScaleFactor: 1,
      acceptDownloads: true,
    });
    const p = await context.newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => {
      console.log('PAGE ERROR', e.stack.slice(0, 600));
      errors.push(e.message);
    });
    p.on('console', (m) => {
      if (!['debug', 'info'].includes(m.type())) console.log(m.type(), m.text().slice(0, 220));
    });
    p.on('request', (r) => {
      if (r.url().startsWith('http')) {
        console.log('Unexpected remote request');
        errors.push(r.url());
      }
    });
    const tap = (sel) => p.locator(sel).first().click();
    const wait = (ms) => p.waitForTimeout(ms);
    const nav = async (name) => {
      await tap('[data-page=' + name + ']');
      await wait(100);
    };
    const txt = (sel) => p.locator(sel).innerText();
    const snap = async (name, fullPage = true) => {
      await p.evaluate(() => document.fonts.ready);
      await wait(170);
      await p.screenshot({ path: qaOut + '/' + name + '.png', fullPage });
    };
    const set = (sel, val) =>
      p.locator(sel).evaluate((n, v) => {
        n.value = v;
        n.dispatchEvent(new Event('input'));
      }, String(val));
    const loaded = async () => {
      await p.locator('#ifcLoading').waitFor({ state: 'hidden', timeout: 45000 });
      await wait(175);
      console.log(
        await txt('#ifcTitle'),
        await txt('#ifcStats'),
        await txt('#match'),
        await txt('#overlaps'),
      );
    };
    const ifc = async (v) => {
      await p.selectOption('#sampleIfc', v);
      await loaded();
    };
    await p.goto(url);
    await wait(160);

    const upper = () => p.screenshot({ path: qaOut + '/landing.png', fullPage: true });
    const dl = async (kind) => {
      await tap('#export');
      const wait = p.waitForEvent('download');
      await tap('[data-out=' + kind + ']');
      const file = await wait;
      const loc = path.join(qaOut, file.suggestedFilename());
      await file.saveAs(loc);
      return loc;
    };
    const allDownloads = {};
    for (const k of ['ifc', 'revit', 'section', 'json', 'search', 'issues', 'rates']) {
      allDownloads[k] = await dl(k);
      assert.ok(fs.statSync(allDownloads[k]).size > 100);
    }
    assert.equal(fs.readFileSync(allDownloads.search, 'utf8').trim().split('\n').length, 4621);
    await upper();
    // Saving another preset must not silently discard edits in the Independent row.
    await p.selectOption('#dMode', '1');
    await set('#dOffset', 520);
    await set('#pOffset', 360);
    await tap('[data-select="1"]');
    await tap('[data-v=section]');
    await tap('[data-cut="1"]');
    await tap('[data-tab=cost]');
    const comparison = await dl('json');
    const comparisonModel = await dl('ifc');
    const selectedRevit = await dl('revit');
    assert.ok(selectedRevit.endsWith('.revit.json'));
    assert.match(await p.innerText('#toast'), /Build model in Revit 2026/);
    await p.setInputFiles('#file', selectedRevit);
    await p.waitForFunction(() => document.getElementById('toast').textContent.includes('Save study'));
    assert.equal(await p.innerText('#bayTitle'), 'West bay');
    const payload = JSON.parse(fs.readFileSync(selectedRevit, 'utf8'));
    const ifcText = fs.readFileSync(comparisonModel, 'utf8');
    assert.equal(payload.schema, 'BayLab.Revit/1');
    assert.equal(payload.items.length, 15);
    assert.ok(payload.items.every((o) => ifcText.includes(o.guid)));
    assert.equal(payload.items.find((o) => o.tag === 'SD-04-03').axis[2], 2490);
    assert.equal(payload.items.filter((o) => o.widthAlongY).length, 2);
    const savedSection = fs.readFileSync(await dl('section'), 'utf8');
    assert.match(savedSection, /B-02 at 3,400 mm.*Local height.*Whole bay Too low/);
    await tap('#restore');
    await tap('#reset');
    await p.setInputFiles('#file', comparison);
    await p.waitForFunction(() => document.getElementById('viewguide').textContent.includes('3,400'));
    assert.match(await txt('#results'), /18,202.88/);
    assert.match(await txt('#results'), /Duct \(m²\)/);
    await p.setInputFiles('#file', comparisonModel);
    await p.locator('#recover').waitFor();
    await tap('#recover');
    await tap('[data-select="3"]');
    assert.equal(await p.inputValue('#dOffset'), '520');
    assert.equal(await p.inputValue('#pOffset'), '360');
    await tap('[data-select="0"]');
    await set('#offset', 570);
    assert.match(await txt('#metrics'), /Contact/);
    assert.doesNotMatch(await txt('#metrics'), /Contact mm/);
    await tap('#restore');
    await tap('#reset');
    await tap('[data-select="0"]');
    await tap('[data-v=section]');
    await tap('[data-tab=check]');
    assert.match(await txt('#results'), /SD-04/);
    assert.match(await txt('#results'), /FW-04/);
    for (const v of [0, 1, 2, 3, 4]) {
      await tap('[data-cut="' + v + '"]');
      assert.ok((await txt('#vector')).includes(['Entry', 'B-02', 'B-01', 'B-03', 'Exit'][v]));
    }
    await tap('[data-cut="2"]');
    await snap('problem');
    await tap('#vector');
    await p.locator('.detailZoom svg').waitFor();
    await tap('#close');
    await tap('[data-select="1"]');
    await tap('#optimize');
    assert.equal(await p.inputValue('#offset'), '320');
    await tap('[data-select="2"]');
    await tap('.scopeWarning');
    assert.match(await txt('#extraReason'), /Gap short|gap short/);
    await tap('#nearby summary');
    await tap('#optimize');
    assert.equal(await p.inputValue('#offset'), '520');
    await tap('[data-select="3"]');
    await p.selectOption('#dMode', '0');
    assert.match(await txt('#summary'), /B-01/);
    await p.selectOption('#pMode', '-1');
    await set('#pOffset', 250);
    await tap('#optimize');
    assert.equal(await p.inputValue('#dOffset'), '320');
    assert.equal(await p.inputValue('#pOffset'), '220');
    await tap('#edit');
    await p.locator('[name=spool]').fill('50');
    await p.locator('[name=pipeRate]').fill('400');
    await tap('#inputs button[type=submit]');
    assert.match(await txt('#results'), /Bends tight/);
    await tap('#edit');
    await p.locator('[name=drop]').fill('250');
    await tap('#inputs button[type=submit]');
    assert.match(await txt('#err'), /duct/);
    await tap('#cancel');
    await tap('#edit');
    await p.locator('[name=ductW]').fill('510');
    await p.locator('[name=spool]').fill('20');
    await tap('#inputs button[type=submit]');
    await tap('[data-tab=cost]');
    assert.match(await txt('#results'), /20\.4768/);
    assert.equal(await p.isVisible('#nearby'), false);
    await p.setInputFiles('#file', allDownloads.json);
    await p.waitForFunction(() => document.getElementById('metrics').innerText.includes('17,763.68'));
    await p.setInputFiles('#file', {
      name: 'v1.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          version: 1,
          route: 1,
          inputs: {
            ...JSON.parse(fs.readFileSync(allDownloads.json, 'utf8')).inputs,
            drop: 300,
            shift: 500,
          },
        }),
      ),
    });
    await wait(150);
    assert.equal(await p.inputValue('#offset'), '300');
    await p.setInputFiles('#file', {
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":2,"route":2,"inputs":{}}'),
    });
    await p.waitForFunction(() => document.getElementById('toast').textContent.includes('must be'));
    assert.equal(await p.inputValue('#offset'), '300');
    await tap('#restore');
    await tap('#reset');
    await nav('design');
    assert.match(await txt('#chartCaption'), /4,620/);
    await set('#lim-under', 20);
    await wait(200);
    assert.match(await txt('#chartCaption'), /4,326/);
    await set('#lim-target', 3000);
    await wait(150);
    assert.match(await txt('#diagram'), /No combination/);
    await tap('#restore');
    await tap('#reset');
    await nav('design');
    await tap('[data-choice=gap]');
    assert.equal(await p.inputValue('#pOffset'), '260');
    await tap('#switchBay');
    await tap('[data-preset="3"]');
    assert.match(await txt('#summary'), /No route fits/);
    await tap('#switchBay');
    await tap('[data-preset="4"]');
    assert.equal(await p.inputValue('#dMode'), '0');
    await nav('inspect');
    await ifc('West-before');
    assert.match(await txt('#overlaps'), /2 possible/);
    await p.selectOption('#pairs', '0');
    assert.match(await txt('#listed'), /2 visible/);
    await tap('#showAll');
    await p.locator('#filter').fill('B-01');
    await tap('#objectList button');
    assert.match(await txt('#itemSize'), /4,800 × 600 × 820/);
    await tap('#adopt');
    await tap('#reset');
    assert.match(await txt('#vector'), /820/);
    await p.setInputFiles('#file', allDownloads.ifc);
    await wait(125);
    await loaded();
    await tap('#recover');
    assert.equal(await p.inputValue('#pOffset'), '220');
    await nav('inspect');
    for (const bay of ['West', 'East'])
      for (const phase of ['before', 'least-cost', 'shared']) {
        await ifc(bay + '-' + phase);
        assert.equal(await p.isVisible('#recover'), true);
        assert.equal(parseInt(await txt('#overlaps')), phase === 'before' ? 2 : 0);
      }
    const wrong = fs.readFileSync(allDownloads.ifc, 'utf8').replace('"depth":820', '"depth":840');
    await p.setInputFiles('#file', {
      name: 'changed.ifc',
      mimeType: 'text/plain',
      buffer: Buffer.from(wrong),
    });
    await wait(120);
    await loaded();
    assert.equal(await p.isVisible('#recover'), false);
    await nav('learn');
    for (const [i, value] of [
      '2780',
      '320',
      '220',
      '17,763.68',
      '332.80',
      '320',
      '60.80',
      '32',
    ].entries()) {
      await tap('[data-step="' + i + '"]');
      await tap('#try');
      if (i >= 6) await loaded();
      if (i === 6) {
        await nav('lab');
        assert.equal(await txt('#bayTitle'), 'East bay');
        assert.equal(await p.inputValue('#pOffset'), '360');
        assert.match(await txt('#metrics'), /2,620 mm/);
        assert.match(await txt('#vector'), /980 mm/);
      }
      await tap('#backToLesson');
      await tap('#hintButton');
      assert.ok((await txt('#feedback')).length > 10);
      await p.locator('#prediction').fill('0');
      await tap('#answerForm button');
      assert.match(await txt('#feedback'), /Try again/);
      await p.locator('#prediction').fill(value);
      await tap('#answerForm button');
      assert.match(await txt('#feedback'), /Correct/);
    }
    await snap('finalLesson');
    await p.pdf({ path: qaOut + '/lessonReport.pdf', preferCSSPageSize: true, printBackground: true });
    assert.match(await p.locator('#report').textContent(), /Catch a missed clash/);
    await tap('#next');
    assert.ok(await p.isVisible('#reuse'));
    await p.reload();
    await nav('learn');
    assert.match(await txt('#steps h2'), /8 \/ 8/);
    await tap('#restart');
    await tap('#reset');
    assert.match(await txt('#steps h2'), /0 \/ 8/);
    const other = await p.context().newPage();
    await other.goto(url + '#lesson-2');
    await other.fill('#prediction', '320 mm');
    const home = await context.newPage();
    await home.goto(require('node:url').pathToFileURL(app + '/START-HERE.html').href);
    await p.fill('#prediction', 'HK$2780');
    await tap('#answerForm button');
    assert.match(await txt('#feedback'), /Enter a number in mm/);
    await p.fill('#prediction', '2,780 mm');
    await tap('#answerForm button');
    await other.waitForFunction(() => document.querySelector('#steps h2').innerText.includes('1 / 8'));
    assert.equal(await other.inputValue('#prediction'), '320 mm');
    await home.waitForFunction(() => document.querySelector('#begin').hash === '#lesson-2');
    assert.equal(await home.locator('a.completed').count(), 1);
    await other.click('#answerForm button');
    await p.waitForFunction(() => document.querySelector('#steps h2').innerText.includes('2 / 8'));
    await tap('#restart');
    await tap('#reset');
    await other.waitForFunction(() => document.querySelector('#steps h2').innerText.includes('0 / 8'));
    await home.waitForFunction(() => document.querySelector('#begin').hash === '#lesson-1');
    await home.close();
    await other.close();
    await tap('.lessonFigure');
    await p.locator('.detailZoom svg').waitFor();
    await tap('#close');
    console.log('Lesson tabs, units and progress reset OK');
    await nav('lab');
    await tap('[data-v=section]');
    await snap('finalSection');
    await p.pdf({
      path: qaOut + '/caseReport.pdf',
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
    });
    const q = await b.newPage();
    await q.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await q.goto(url);
    assert.equal(await q.locator('#vector svg').isVisible(), true);
    await q.close();

    {
      await p.goto(url + '#takeoff');
      await loaded();
      assert.match(await txt('#itemQuote'), /5,657.60/);
      assert.match(await txt('#itemQuote'), /480.00/);
      assert.match(await txt('#visibleCost'), /10 of 10 priced.*18,202.88/);
      await snap('trace-cost');
      await p.pdf({ path: qaOut + '/ifcReport.pdf', preferCSSPageSize: true, printBackground: true });
      assert.match(await p.locator('#report').textContent(), /5,657.60/);
      const saveBill = async (name) => {
        const [d] = await Promise.all([p.waitForEvent('download'), tap('#billCsv')]);
        await d.saveAs(path.join(qaOut, name + '.csv'));
      };
      await saveBill('west');
      await ifc('building');
      assert.match(await txt('#visibleCost'), /3,003 of 3,015 priced.*13,952,410.11/);
      await saveBill('federation');
      await p.selectOption('#storey', { label: 'Level 04' });
      assert.match(await txt('#visibleCost'), /368 of 368 priced.*1,671,561.17/);
      await saveBill('level04');
      await p.fill('#filter', '04-W-SD-04-03');
      assert.match(await txt('#visibleCost'), /1 of 1 priced.*6,137.60/);
      await tap('#objectList button');
      await tap('#itemData summary');
      assert.match(await txt('#propertySets'), /10.88/);
      await p.setInputFiles(
        '#file',
        ['Faculty-Civil', 'Faculty-Services'].map((v) => app + '/models/' + v + '.ifc'),
      );
      await wait(180);
      await loaded();
      assert.match(await txt('#visibleCost'), /3,003 of 3,015 priced.*13,952,410.11/);
      await snap('federation');
      for (const [files, message] of [
        [['Faculty-Civil', 'Faculty-Services', 'Level04-Combined'], '368 repeated element IDs'],
        [['West-shared', 'East-shared'], 'local coordinates'],
      ]) {
        await p.setInputFiles(
          '#file',
          files.map((v) => app + '/models/' + v + '.ifc'),
        );
        await p.waitForFunction(
          (m) => document.getElementById('toast').textContent.includes(m),
          message,
          { timeout: 45000 },
        );
        assert.match(await txt('#visibleCost'), /3,003 of 3,015 priced.*13,952,410.11/);
      }
      console.log('Duplicate and misaligned models rejected, previous bill preserved');
      await ifc('core-before');
      assert.match(await txt('#overlaps'), /4 possible/);
      await p.selectOption('#screenScope', 'beam');
      assert.match(await txt('#overlaps'), /No relevant/);
      await ifc('core-after');
      assert.match(await txt('#overlaps'), /0 possible/);
      await ifc('site');
      assert.match(await txt('#ifcStats'), /1,044/);
      for (const width of [1440, 1024, 886, 815, 740, 430, 390, 320]) {
        await p.setViewportSize({ width, height: 865 });
        for (const module of ['lab', 'design', 'learn', 'inspect']) {
          await nav(module);
          const extra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          assert.equal(extra, 0, module + ' horizontal overflow at ' + width);
          if (width === 390) await snap(module + '-phone');
        }
      }
      await p.setViewportSize({ width: 1440, height: 990 });
    }

    {
      await p.goto(url + '#challenge');
      assert.equal(await p.locator('#assignment').isVisible(), true);
      await tap('#reviewRoute');
      assert.match(await txt('#critique'), /283.84/);
      await set('#dOffset', 590);
      await set('#pOffset', 290);
      await tap('#reviewRoute');
      assert.match(await txt('#critique'), /20.00 mm more/);
      await set('#pOffset', 310);
      await tap('#reviewRoute');
      assert.match(await txt('#critique'), /Pass.*7.92/);
      assert.match(await txt('#metrics'), /19,652.08/);
      await p
        .locator('#rationale')
        .fill('The north face of B-01 controls the gap to the pipe. Verify the actual supports.');
      await snap('challSolved');
      const [memo] = await Promise.all([p.waitForEvent('download'), tap('#memo')]);
      assert.match(
        fs.readFileSync(await memo.path(), 'utf8'),
        /Meets the brief[\s\S]+19,652.08[\s\S]+actual supports/,
      );
      const savedReview = await dl('json');
      await set('#pOffset', 320);
      await tap('#reviewRoute');
      assert.equal(await p.inputValue('#rationale'), '');
      assert.match(await txt('#critique'), /Pass.*0.32/);
      await set('#pOffset', 330);
      await tap('#reviewRoute');
      assert.match(await txt('#critique'), /Revise.*7.28/);
      await p.setViewportSize({ width: 360, height: 800 });
      assert.equal(await p.evaluate(() => document.body.scrollWidth), 360);
      await snap('challMobile');
      await p.setViewportSize({ width: 1440, height: 990 });
      await p.setInputFiles('#file', savedReview);
      await p.waitForFunction(() =>
        document.getElementById('rationale').value.includes('actual supports'),
      );
      assert.match(await txt('#critique'), /Pass.*7.92/);
      const malformed = JSON.parse(fs.readFileSync(savedReview, 'utf8'));
      malformed.offsets = [590, 320];
      await p.setInputFiles('#file', {
        name: 'other.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(malformed)),
      });
      await p.waitForFunction(() => document.getElementById('toast').textContent.includes('skipped'));
      await tap('#reviewRoute');
      assert.equal(await p.inputValue('#rationale'), '');
      console.log('Challenge and memo OK');
    }

    {
      await p.goto(url + '#West-before');
      await loaded();
      for (const model of ['West-before', 'East-before', 'core-before']) {
        if (model !== 'West-before') await ifc(model);
        const opts = await p.locator('#pairs option').allTextContents();
        console.log(model, opts);
        for (let i = 1; i < opts.length; i++) {
          await p.selectOption('#pairs', String(i - 1));
          await wait(70);
          assert.equal(await p.isVisible('#saveIssue'), true);
          await tap('#fitIssue');
          await wait(60);
          assert.match(await txt('#boxRange'), /Confirm on solids/);
          const msgs =
            model === 'core-before'
              ? 'Review the shaft penetration on M-402. Confirm the reserved width and height, sleeve, fire seal and discipline owner. Compare with Core-after.ifc and recheck actual solids before closure.'
              : 'Review the service against beam B-01 before adopting the repeated offsets on sheet M-401. Check 70 mm separation and 2,400 mm headroom in ' +
                model.replace('before', 'shared') +
                '.ifc. Confirm real bends and support space.';
          await p.fill('#issueNote', msgs);
          const [file] = await Promise.all([p.waitForEvent('download'), tap('#saveIssue')]);
          const dest = path.join(qaOut, model + '-' + i + '.bcfzip');
          await file.saveAs(dest);
          assert.ok(fs.statSync(dest).size > 1600);
          if (i === 1) await snap('handoff' + model);
        }
        await tap('#showAll');
        assert.equal(await p.isVisible('#saveIssue'), false);
      }
    }

    {
      await p.goto(url + '#issues');
      await loaded();
      assert.equal(await p.locator('#topics option').count(), 8);
      for (let n = 0; n < 8; n++) {
        if (n !== 0) {
          await p.selectOption('#topics', String(n));
          await loaded();
        }
        assert.match(await txt('#topicMessage'), /Original.*1 possible overlap/);
        assert.equal(await p.isVisible('#saveIssue'), true);
        if ([0, 3, 5].includes(n)) await snap('bcf' + n);
        if (n === 0)
          await p.fill('#issueNote', 'Confirm a new hanger location for the original west duct.');
        if (n === 1) assert.doesNotMatch(await p.inputValue('#issueNote'), /new hanger/);
        await tap('#showRevision');
        await loaded();
        assert.match(await txt('#topicMessage'), /Revision.*0 possible overlaps/);
        assert.match(await txt('#listed'), n < 4 ? /6 visible/ : /2 visible/);
        if (n == 0 || n == 7) await snap('revised' + n);
        if (n === 0) {
          await tap('#showTopic');
          await loaded();
          assert.match(await p.inputValue('#issueNote'), /new hanger/);
        }
      }
      await tap('#showTopic');
      await loaded();
      await p.fill('#issueNote', 'Verify both ends. Include the sleeve & an access allowance.');
      const [sav] = await Promise.all([p.waitForEvent('download'), tap('#saveIssue')]);
      const entry = path.join(qaOut, 'note.bcfzip');
      await sav.saveAs(entry);
      await tap('#closeTopics');
      await ifc('site');
      await p.setInputFiles('#file', entry);
      await wait(150);
      await loaded();
      assert.equal(await p.locator('#topics option').count(), 1);
      assert.match(await txt('#topicDescription'), /sleeve & an access/);
      assert.match(await txt('#topicMessage'), /Original.*Core-before/);
      await p.setViewportSize({ width: 320, height: 710 });
      assert.equal(await p.evaluate(() => document.body.scrollWidth), 320);
      await snap('phoneIssue');
      await p.setViewportSize({ width: 1440, height: 990 });
      await p.setInputFiles('#file', {
        name: 'bad.bcfzip',
        mimeType: 'application/zip',
        buffer: Buffer.from('not an archive'),
      });
      await p.waitForFunction(() =>
        document.getElementById('toast').textContent.includes('valid BayLab'),
      );
      console.log('Reopened 8 cases and a user note and rejected an invalid pack.');
    }

    {
      await p.goto(require('node:url').pathToFileURL(app + '/learning/South-shade.html').href);
      await snap('shadeFirst');
      assert.equal(await txt('#fraction'), '45.2%');
      assert.equal(await txt('#total'), '177.92 m²');
      await set('#depth', 900);
      assert.match(await txt('#check'), /Correct/);
      assert.match(await txt('#delta'), /18,236.80/);
      await set('#angle', 75);
      assert.equal(await txt('#fraction'), '100.0%');
      await snap('shadeHigh');
      await set('#angle', 10);
      await set('#depth', 50);
      await snap('shadeLow');
      await tap('#reset');
      await p.setViewportSize({ width: 360, height: 790 });
      assert.equal(await p.evaluate(() => document.body.scrollWidth), 360);
      await snap('shadePhone');
      await p.setViewportSize({ width: 1440, height: 990 });
      await p.pdf({ path: qaOut + '/shade.pdf', preferCSSPageSize: true, printBackground: true });
      await p.goto(url + '#shade');
      await loaded();
      assert.match(await txt('#itemQuote'), /2,558.40/);
      assert.match(await txt('#visibleCost'), /2 of 2 priced/);
      await snap('shadeIFC');
    }

    {
      await p.goto(url + '#nearby');
      assert.equal(await txt('#extraStatus'), '2 overlaps');
      assert.equal(await p.locator('#extraRows td.danger').count(), 2);
      const [extra] = await Promise.all([p.waitForEvent('download'), tap('#extraCsv')]);
      const extraText = fs.readFileSync(await extra.path(), 'utf8');
      assert.equal(extraText.trim().split('\n').length, 7);
      assert.match(extraText, /04-CW-M/);
      await snap('nearbyTrial');
      assert.match(await txt('#extraTotal'), /676 of 4,620/);
      const [every] = await Promise.all([p.waitForEvent('download'), tap('#extraAll')]);
      await every.saveAs(path.join(qaOut, 'nearby-layouts.csv'));
      const exported = fs
        .readFileSync(await every.path(), 'utf8')
        .trim()
        .split(/\r?\n/);
      assert.equal(exported.length, 4621);
      assert.equal(exported.filter((line) => line.endsWith('"Pass"')).length, 676);
      await tap('[data-main="1"]');
      await loaded();
      assert.match(await txt('#itemName'), /Sprinkler/);
      assert.match(await txt('#listed'), /3 visible/);
      await nav('lab');
      assert.equal(await txt('#extraStatus'), '2 overlaps');
      await tap('[data-preview=shared]');
      assert.match(await txt('#extraReason'), /170 mm/);
      assert.equal(await txt('#extraStatus'), 'All 6 clear');
      assert.equal(await p.inputValue('#dOffset'), '520');
      assert.equal(await p.inputValue('#pOffset'), '360');
      await p.setViewportSize({ width: 320, height: 740 });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320);
      await tap('#extraDrawing');
      await p.locator('.detailZoom svg').waitFor();
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320);
      await tap('#close');
      await p.setViewportSize({ width: 1440, height: 990 });
      const startUrl = require('node:url').pathToFileURL(app + '/START-HERE.html').href;
      await p.goto(startUrl);
      await p.waitForFunction(() => document.querySelector('#film').readyState >= 1);
      assert.equal(await p.locator('.tape button').count(), 10);
      assert.equal(await p.locator('.path li').count(), 8);
      assert.equal(await p.locator('.scriptRow').count(), 10);
      console.log(
        'Media',
        await p.evaluate(() => {
          const f = document.querySelector('video');
          return [
            f.duration,
            f.videoWidth,
            f.videoHeight,
            [...f.textTracks].map((t) => [t.label, t.cues?.length]),
          ];
        }),
      );
      await snap('homeDesk', false);
      await snap('homeAll');
      await tap('#cc');
      await p.locator('#cc[aria-pressed=true]').waitFor();
      await p.locator('.tape button').nth(3).click();
      await p.waitForFunction(() => document.querySelector('#film').currentTime > 40.8);
      await p.locator('video').evaluate((n) => n.pause());
      await snap('homeCaptions', false);
      for (let i = 0; i < 10; i++) {
        await p.locator('.tape button').nth(i).click();
        await wait(75);
        await p.locator('#film').evaluate((f) => f.pause());
        assert.equal(await p.locator('.tape button[aria-current=true]').count(), 1);
      }
      await tap('summary');
      assert.equal(await p.locator('.scriptRow').first().isVisible(), true);
      await tap('summary');
      await p.evaluate(() => window.scrollTo(0, 0));
      for (let n of [1024, 855, 750, 420, 360, 320]) {
        await p.setViewportSize({ width: n, height: 800 });
        assert.equal(await p.evaluate(() => document.body.scrollWidth), n);
        if ([855, 360].includes(n)) await snap('start' + n, false);
      }
      await p.setViewportSize({ width: 1440, height: 990 });
      await tap('.kitJump');
      await p.locator('#kitHeading').waitFor();
      assert.equal(new URL(p.url()).hash, '#revit');
      for (const selector of ['#kitDownload', '#bundles a[download]']) {
        const anchor = p.locator(selector);
        const source = require('node:url').fileURLToPath(await anchor.evaluate((a) => a.href));
        const waitForFile = p.waitForEvent('download');
        await anchor.click();
        const downloaded = await waitForFile;
        const dest = path.join(qaOut, downloaded.suggestedFilename());
        await downloaded.saveAs(dest);
        assert.deepEqual(fs.readFileSync(dest), fs.readFileSync(source));
      }
      const links = await p.locator('a').evaluateAll((links) => links.map((el) => el.href));
      const missing = links.filter((u) => !fs.existsSync(require('node:url').fileURLToPath(u)));
      console.log(
        'Links',
        links.length,
        'missing',
        Array.from(new Set(missing.map((v) => path.basename(v)))),
      );

      assert.deepEqual(missing, []);
    }

    assert.equal(errors.length, 0);
    console.log('QA Passed');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.log(String(e.stack).slice(0, 1000));
  process.exitCode = 1;
});
