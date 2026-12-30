/* Exports (JSON, ZIP, PDF) and the command line tool. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const TT = require('../js/model.js');
require('../js/scheduler.js');
require('../js/pdf.js');
require('../js/bundle.js');

const data = TT.defaultData();
data.timetable = TT.generate(data).timetable;
const cli = path.join(__dirname, '..', 'cli.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tt-'));

test('ZIP bundle round-trips the data', async () => {
  const files = TT.bundleFiles(data);
  assert.deepStrictEqual(files.map(f => f.name), ['timetable.json', 'timetable.pdf', 'README.txt']);
  const back = TT.fromJSON(await TT.unzipText(TT.zip(files), 'timetable.json'));
  assert.deepStrictEqual(back, data);
});

test('PDF is well formed and has a page per class and teacher', () => {
  const text = Buffer.from(TT.makePdf(data)).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4') && text.endsWith('%%EOF\n'));
  const pages = +/\/Count (\d+)/.exec(text)[1];
  assert.ok(pages >= data.classes.length + data.teachers.length + 4);
  const xref = +/startxref\n(\d+)/.exec(text)[1];
  assert.strictEqual(text.slice(xref, xref + 4), 'xref');
});

test('timetable pages of the PDF are in capitals', () => {
  const text = Buffer.from(TT.makePdf(data)).toString('latin1');
  assert.ok(text.includes('(MONDAY)') && text.includes('(GRADE 8A)') && text.includes('(FIRST BREAK)'));
  assert.ok(!text.includes('(Monday)'));
  assert.ok(text.includes('(PERIOD 8)'));
  /* Nothing on a timetable page may be cut off. */
  assert.ok(!text.split('stream').filter(p => p.includes('(MONDAY)')).some(p => p.includes('...)')));
});

test('JSON is stable and puts one record on each line', () => {
  const text = TT.toJSON(data);
  assert.strictEqual(TT.toJSON(TT.fromJSON(text)), text);
  assert.strictEqual(text.split('\n').filter(l => l.includes('"lesson":')).length, data.timetable.placements.length);
});

test('files that are not timetables are refused', async () => {
  assert.throws(() => TT.fromJSON('{"a":1}'), /not a school timetable/);
  assert.throws(() => TT.fromJSON(JSON.stringify({ format: TT.FORMAT, formatVersion: 99 })), /newer version/);
  await assert.rejects(TT.unzipText(new Uint8Array(40), 'timetable.json'), /damaged/);
});

test('names with accents and brackets survive the PDF', () => {
  const d = structuredClone(data);
  d.school.name = 'Hoërskool (Noord) \\ 中';
  const text = Buffer.from(TT.makePdf(d)).toString('latin1');
  assert.ok(text.includes('Hoërskool \\(Noord\\) \\\\ ?'));
});

test('command line writes a bundle, commits it, and only commits changes', () => {
  const dir = tmp();
  const env = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'commit.gpgsign', GIT_CONFIG_VALUE_0: 'false' });
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { env, encoding: 'utf8' });
  const out = path.join(dir, 'school');
  assert.match(run('--out', out, '--git'), /Committed/);
  assert.match(run('--in', path.join(out, 'timetable.json'), '--out', out, '--git'), /No changes/);
  assert.match(run('--in', path.join(out, 'timetable.json'), '--out', out, '--seed', '9', '--git'), /Committed/);
  assert.strictEqual(execFileSync('git', ['-C', out, 'rev-list', '--count', 'HEAD'], { encoding: 'utf8' }).trim(), '2');
  const zipped = path.join(dir, 'b.zip');
  run('--out', zipped);
  assert.match(run('--in', zipped, '--out', path.join(dir, 'again')), /Wrote/);
});

test('command line reports bad options', () => {
  const r = spawnSync(process.execPath, [cli, '--nope'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /Unknown option/);
});
