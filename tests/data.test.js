/* Data generation: the sample school, the curriculum maths, staffing and the timetable generator. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const TT = require('../js/model.js');
require('../js/scheduler.js');

const data = TT.defaultData();
const periods = TT.lessonPeriods(data);
const lessonsOf = c => data.lessons.filter(l => l.classes.includes(c));
const subjectsOf = c => new Set(lessonsOf(c).flatMap(l => l.sessions.map(s => s.subject)));
const loadOf = (d, id) => { const p = TT.lessonPeriods(d); return d.lessons.reduce((a, l) => a + (l.sessions.some(s => s.teacher === id) ? p[l.id] : 0), 0); };
const solve = d => {
  const r = TT.generate(d);
  assert.ok(r.ok, r.errors.join());
  d.timetable = r.timetable;
  assert.deepStrictEqual(TT.verify(d), []);
  return d;
};

test('35 classes, Grades 8-12 with A to G, each with a full 40-period week', () => {
  assert.strictEqual(data.classes.length, 35);
  for (let g = 8; g <= 12; g++) assert.strictEqual(data.classes.filter(c => c.grade === g).map(c => c.id.slice(-1)).join(''), 'ABCDEFG');
  for (const c of data.classes) assert.strictEqual(lessonsOf(c.id).reduce((a, l) => a + periods[l.id], 0), 40, c.id);
  assert.deepStrictEqual(TT.check(data), []);
});

test('Grades 8-9 take all nine Senior Phase subjects', () => {
  for (const c of data.classes.filter(c => c.grade <= 9))
    assert.deepStrictEqual([...subjectsOf(c.id)].sort(), ['AFRFAL', 'CA', 'EMS', 'ENGHL', 'LO', 'MATH', 'NS', 'SS', 'TECH'], c.id);
});

test('Grades 10-12 take two languages, a maths, Life Orientation and three elective blocks', () => {
  for (const c of data.classes.filter(c => c.grade >= 10)) {
    const s = subjectsOf(c.id);
    for (const id of ['ENGHL', 'AFRFAL', 'LO', 'MATH', 'MLIT']) assert.ok(s.has(id), c.id + ' ' + id);
    assert.strictEqual(lessonsOf(c.id).filter(l => /^E[123]$/.test(l.slot)).length, 3);
  }
});

test('CAPS phases total 27.5 hours and periods fill any week exactly', () => {
  for (const phase of Object.values(data.curriculum)) {
    assert.strictEqual(phase.slots.reduce((a, s) => a + s.hours, 0), 27.5);
    for (let cycle = 25; cycle <= 60; cycle++) {
      const share = TT.allocate(phase.slots, cycle);
      assert.strictEqual(Object.values(share).reduce((a, b) => a + b), cycle);
      for (const s of phase.slots) assert.ok(Math.abs(share[s.id] - s.hours * cycle / 27.5) < 1, s.id + ' ' + cycle);
    }
  }
});

test('sample staff: unique, every group covered, no one overloaded or doubled up', () => {
  const ids = new Set(data.teachers.map(t => t.id));
  assert.strictEqual(ids.size, data.teachers.length);
  assert.strictEqual(new Set(data.teachers.map(t => t.name)).size, data.teachers.length);
  for (const l of data.lessons) {
    for (const s of l.sessions) assert.ok(ids.has(s.teacher), l.id);
    assert.strictEqual(new Set(l.sessions.map(s => s.teacher)).size, l.sessions.length, l.id);
  }
  for (const t of data.teachers) {
    assert.ok(loadOf(data, t.id) <= t.maxPeriods, t.name);
    const taught = data.lessons.flatMap(l => l.sessions.filter(s => s.teacher === t.id).map(s => s.subject));
    assert.deepStrictEqual([...t.subjects].sort(), [...new Set(taught)].sort(), t.name);
  }
});

test('the sample is the same every time it is made', () => {
  assert.deepStrictEqual(TT.defaultData(), data);
});

test('empty groups get teachers without moving existing ones', () => {
  const d = structuredClone(data);
  const gone = d.teachers.splice(3, 1)[0].id;
  TT.assignMissing(d);
  assert.deepStrictEqual(TT.check(d), []);
  assert.strictEqual(new Set(d.teachers.map(t => t.id)).size, d.teachers.length);
  d.lessons.forEach((l, i) => l.sessions.forEach((s, j) => {
    const before = data.lessons[i].sessions[j].teacher;
    if (before !== gone) assert.strictEqual(s.teacher, before);
  }));
});

test('timetables are free of clashes for several seeds', () => {
  const d = structuredClone(data);
  for (const seed of [1, 2, 3, 4, 5]) {
    const r = TT.generate(d, { seed });
    assert.ok(r.ok, seed + ': ' + r.errors.join());
    d.timetable = r.timetable;
    assert.deepStrictEqual(TT.verify(d), []);
  }
});

test('same data and seed give the same timetable', () => {
  assert.deepStrictEqual(TT.generate(data, { seed: 7 }).timetable, TT.generate(data, { seed: 7 }).timetable);
});

test('subjects are spread over the week', () => {
  const d = solve(structuredClone(data));
  const perDay = {};
  for (const p of d.timetable.placements) perDay[p.lesson + '/' + p.day] = (perDay[p.lesson + '/' + p.day] || 0) + 1;
  const extra = d.lessons.reduce((a, l) => a + [0, 1, 2, 3, 4].reduce((b, day) => b + Math.max(0, (perDay[l.id + '/' + day] || 0) - Math.ceil(periods[l.id] / 5)), 0), 0);
  assert.ok(extra <= 20, extra + ' periods above an even spread');
});

test('sample schools with shorter, longer and uneven weeks all solve', () => {
  for (const week of [[6, 6, 6, 6, 6], [7, 7, 7, 7, 7], [8, 8, 8, 8, 6], [8, 8, 8, 8, 5], [9, 9, 9, 9, 9], [10, 10, 10, 10, 8]]) {
    const d = structuredClone(data);
    d.day.periodsPerDay = week;
    d.teachers = [];
    TT.assignMissing(d);
    solve(d);
    assert.ok(d.timetable.placements.every(p => p.period < week[p.day]), week.join());
  }
});

test('teacher unavailability is respected', () => {
  const d = structuredClone(data);
  d.teachers[0].unavailable = [[0, 0], [4, 7]];
  solve(d);
});

test('verify notices double bookings and missing periods', () => {
  const d = solve(structuredClone(data));
  const first = d.timetable.placements.shift();
  assert.match(TT.verify(d).join(), /has \d+ of \d+ periods/);
  d.timetable.placements.push(first, Object.assign({}, first));
  assert.match(TT.verify(d).join(), /double-booked/);
});

test('problems are explained before generating', () => {
  const broken = (edit, message) => {
    const d = structuredClone(data);
    edit(d);
    const r = TT.generate(d);
    assert.strictEqual(r.ok, false);
    assert.match(r.errors.join(' '), message);
  };
  broken(d => { d.lessons[0].periods = 30; }, /needs \d+ periods but the week only has 40/);
  broken(d => { d.lessons[0].sessions[0].teacher = null; }, /no teacher/);
  broken(d => { d.teachers[0].maxPeriods = 1; }, /can teach at most 1/);
  broken(d => { d.lessons[0].classes = ['13Z']; }, /does not exist/);
  broken(d => { d.day.end = '08:00'; }, /less than 5 minutes/);
  broken(d => {
    const english = d.lessons.find(l => l.id === '10A-HL').sessions[0].teacher;
    for (const l of d.lessons) if (l.grade === 10 && l.slot === 'HL') l.sessions[0].teacher = english;
  }, /too much Grade 10 teaching/);
});

test('bell times run from start to end with breaks in place', () => {
  const { rows } = TT.bellTimes(data.day);
  assert.strictEqual(rows[0].start, '07:45');
  assert.strictEqual(rows.at(-1).end, '14:30');
  rows.slice(1).forEach((r, i) => assert.strictEqual(r.start, rows[i].end));
  assert.deepStrictEqual(rows.map(r => r.type[0]).join(''), 'rpppbpppbpp');
});
