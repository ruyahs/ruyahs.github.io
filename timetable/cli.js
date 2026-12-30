#!/usr/bin/env node
/* Build a timetable bundle without a browser, optionally committing it to Git. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const TT = require('./js/model.js');
require('./js/scheduler.js');
require('./js/pdf.js');
require('./js/bundle.js');

const HELP = `Usage: node cli.js [options]
  --in <file>     timetable.json or bundle .zip to start from (default: South African sample school)
  --out <path>    folder, or a file name ending in .zip (default: ./timetable-out)
  --seed <n>      generate again with this seed (default: keep the file's timetable, else 1)
  --git           commit the folder to Git (creates the repository if needed)
  --message <m>   commit message`;

async function main(argv) {
  const opt = { out: 'timetable-out' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--git') opt.git = true;
    else if (a === '--help') return console.log(HELP);
    else if (['--in', '--out', '--seed', '--message'].includes(a) && argv[i + 1] !== undefined) opt[a.slice(2)] = argv[++i];
    else throw new Error('Unknown option ' + a + '\n' + HELP);
  }
  const zipped = opt.out.endsWith('.zip');
  if (opt.git && zipped) throw new Error('--git needs --out to be a folder.');

  let data = TT.defaultData();
  if (opt.in) {
    const bytes = fs.readFileSync(opt.in);
    data = TT.fromJSON(opt.in.endsWith('.zip') ? await TT.unzipText(bytes, 'timetable.json') : bytes.toString('utf8'));
  }
  const errors = TT.check(data);
  if (errors.length) throw new Error(errors.join('\n'));
  if (opt.seed !== undefined || !data.timetable || TT.verify(data).length) {
    const result = TT.generate(data, { seed: Number(opt.seed) || 1 });
    if (!result.ok) throw new Error(result.errors.join('\n'));
    data.timetable = result.timetable;
  }

  const files = TT.bundleFiles(data);
  if (zipped) {
    fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
    fs.writeFileSync(opt.out, TT.zip(files));
    return console.log('Wrote ' + opt.out);
  }
  fs.mkdirSync(opt.out, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(opt.out, f.name), f.data);
  console.log('Wrote ' + files.map(f => f.name).join(', ') + ' to ' + opt.out);
  if (!opt.git) return;

  const git = (...args) => execFileSync('git', ['-C', opt.out, ...args], { encoding: 'utf8' });
  if (!fs.existsSync(path.join(opt.out, '.git'))) git('init');
  const names = files.map(f => f.name);
  git('add', '--', ...names);
  if (!git('status', '--porcelain', '--', ...names).trim()) return console.log('No changes to commit.');
  git('commit', '-m', opt.message || `Timetable ${data.school.year} revision ${data.revision}`, '--', ...names);
  console.log('Committed.');
}

main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
