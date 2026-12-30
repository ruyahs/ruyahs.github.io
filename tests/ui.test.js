/* Browser tests in Chromium through Playwright, including screenshot comparisons.
   Skipped when Playwright is not installed. After an intended visual change run:
     UPDATE_SNAPSHOTS=1 node --test tests/ui.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');

let playwright = null;
try { playwright = require('playwright'); } catch (e) { /* optional */ }

const root = path.join(__dirname, '..');
const shots = path.join(__dirname, 'screenshots');
const failures = path.join(os.tmpdir(), 'timetable-visual-failures');

test('browser interface', { skip: !playwright && 'Playwright is not installed' }, async t => {
  /* Served over HTTP so the background worker is exercised too. */
  const server = http.createServer((req, res) => {
    const file = path.join(root, path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^([/\\]|\.\.)+/, '') || 'index.html');
    fs.readFile(file, (err, body) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' }[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await playwright.chromium.launch();
  t.after(async () => { await browser.close(); server.close(); });

  const errors = [];
  async function open(options, address) {
    const context = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, colorScheme: 'light', reducedMotion: 'reduce', acceptDownloads: true }, options));
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
    await page.goto(address || url);
    return page;
  }
  const generate = async page => {
    await page.getByRole('button', { name: /^Generate/ }).click();
    await page.locator('table.week').waitFor({ timeout: 60000 });
  };
  const tab = (page, name) => page.getByRole('navigation').getByRole('button', { name }).click();
  const save = async (page, name) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]);
    return fs.readFileSync(await download.path());
  };
  const sideways = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  /* Compare in the browser, so no image library is needed. */
  async function matches(page, name) {
    const png = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    const file = path.join(shots, name + '.png');
    if (process.env.UPDATE_SNAPSHOTS || !fs.existsSync(file)) {
      assert.ok(!process.env.CI || process.env.UPDATE_SNAPSHOTS, 'Missing baseline ' + name);
      fs.mkdirSync(shots, { recursive: true });
      fs.writeFileSync(file, png);
      return;
    }
    const different = await page.evaluate(async ([a, b]) => {
      const load = async s => createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob());
      const [x, y] = [await load(a), await load(b)];
      if (x.width !== y.width || x.height !== y.height) return 1;
      const pixels = img => { const c = new OffscreenCanvas(img.width, img.height).getContext('2d'); c.drawImage(img, 0, 0); return c.getImageData(0, 0, img.width, img.height).data; };
      const [p, q] = [pixels(x), pixels(y)];
      let n = 0;
      for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 40) n++;
      return n / (p.length / 4);
    }, [fs.readFileSync(file).toString('base64'), png.toString('base64')]);
    if (different > 0.005) {
      fs.mkdirSync(failures, { recursive: true });
      fs.writeFileSync(path.join(failures, name + '.png'), png);
      assert.fail(`${name}: ${(different * 100).toFixed(1)}% of pixels changed; see ${failures}`);
    }
  }

  const page = await open();

  await t.test('first visit', async () => {
    await page.getByText('No timetable yet').waitFor();
    await matches(page, 'first-visit');
  });

  await t.test('generate, then view a class and a teacher', async () => {
    await generate(page);
    /* A header row of periods, then one row per day. */
    assert.strictEqual(await page.locator('table.week tr').count(), 6);
    assert.match(await page.locator('table.week tr').first().innerText(), /PERIOD 1[^]*PERIOD 8/);
    assert.deepStrictEqual(await page.locator('table.week th.day').allTextContents(), ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    await matches(page, 'class-8a');
    await page.getByLabel('Class', { exact: true }).selectOption('10C');
    assert.match(await page.locator('#view').innerText(), /ELECTIVE BLOCK 1/);
    await matches(page, 'class-10c');
    await page.getByLabel('Show').selectOption('teacher');
    await page.locator('table.week td b').first().waitFor();
    await matches(page, 'teacher');
  });

  await t.test('every editing screen renders', async () => {
    for (const [name, shot] of [['School day', 'day'], ['Subjects', 'subjects'], ['Teachers', 'teachers'], ['Classes & lessons', 'lessons'], ['Export & import', 'files']]) {
      await tab(page, name);
      assert.strictEqual(await page.locator('#status').innerText(), '', name);
      await matches(page, shot);
    }
  });

  await t.test('downloads a ZIP and opens it in a fresh browser', async () => {
    await tab(page, 'Export & import');
    const pdf = await save(page, 'Download PDF');
    assert.strictEqual(pdf.subarray(0, 5).toString(), '%PDF-');
    const zip = await save(page, 'Download ZIP bundle');
    const other = await open();
    await tab(other, 'Export & import');
    await other.getByLabel('Open a timetable file').setInputFiles({ name: 'x.zip', mimeType: 'application/zip', buffer: zip });
    await other.locator('table.week').waitFor();
    await other.context().close();
  });

  await t.test('edits are saved, and structural edits discard the timetable', async () => {
    await tab(page, 'School day');
    await page.getByLabel('School name').fill('Test High');
    await page.getByLabel('School name').press('Tab');
    await page.getByLabel('Friday').fill('7');
    await page.getByLabel('Friday').press('Tab');
    await page.reload();
    await tab(page, 'School day');
    assert.strictEqual(await page.getByLabel('School name').inputValue(), 'Test High');
    await tab(page, 'Timetables');
    await page.getByText('No timetable yet').waitFor();
  });

  await t.test('adding and removing classes and teachers', async () => {
    const p = await open();
    await tab(p, 'Classes & lessons');
    await p.getByRole('button', { name: 'Add a class to this grade' }).click();
    assert.match(await p.locator('#status').innerText(), /no teacher/);
    await p.getByRole('button', { name: 'Give empty groups sample teachers' }).click();
    assert.strictEqual(await p.locator('#status').innerText(), '');
    await tab(p, 'Timetables');
    await generate(p);
    await p.getByLabel('Class', { exact: true }).selectOption('8H');
    assert.ok(await p.locator('table.week td b').count() === 40);
    await tab(p, 'Classes & lessons');
    await p.locator('button[data-act=removeClass][data-id="8H"]').click();
    await tab(p, 'Teachers');
    await p.getByRole('button', { name: 'Remove' }).first().click();
    assert.match(await p.locator('#status').innerText(), /no teacher/);
    await p.context().close();
  });

  await t.test('problems are shown in words', async () => {
    await tab(page, 'Classes & lessons');
    await page.getByLabel('Periods a week').first().fill('40');
    await page.getByLabel('Periods a week').first().press('Tab');
    assert.match(await page.locator('#status').innerText(), /Class 8A needs \d+ periods/);
  });

  await t.test('a hostile data file cannot inject markup', async () => {
    const evil = await open();
    await tab(evil, 'Export & import');
    const json = await save(evil, 'Download data (JSON)');
    const d = JSON.parse(json);
    d.school.name = d.teachers[0].name = d.classes[0].name = d.lessons[0].label = d.day.days[0] = '"><img src=x onerror="window.hacked=1">';
    await evil.getByLabel('Open a timetable file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) });
    for (const name of ['Timetables', 'School day', 'Teachers', 'Classes & lessons']) await tab(evil, name);
    assert.strictEqual(await evil.locator('#view img').count(), 0);
    assert.strictEqual(await evil.evaluate(() => window.hacked), undefined);
    await evil.context().close();
  });

  await t.test('phone width has no sideways page scrolling; dark mode renders', async () => {
    const phone = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    await generate(phone);
    for (const name of ['Timetables', 'School day', 'Subjects', 'Teachers', 'Classes & lessons', 'Export & import']) {
      await tab(phone, name);
      assert.ok(await sideways(phone) <= 0, name);
    }
    await tab(phone, 'Timetables');
    await matches(phone, 'phone-dark');
    await phone.context().close();
  });

  await t.test('works when opened straight from disk', async () => {
    const local = await open({}, pathToFileURL(path.join(root, 'index.html')).href);
    errors.length = 0; /* Chromium logs the refused worker; the page then generates itself. */
    await generate(local);
    errors.length = 0;
    await local.context().close();
  });

  assert.deepStrictEqual(errors, []);
});
