/* Data model, South African (CAPS) defaults, bell times and validation. */
(function (root) {
  'use strict';
  const TT = root.TT || (root.TT = {});

  const FORMAT = 'za-school-timetable';
  const LETTERS = 'ABCDEFG'.split('');

  const pad = n => String(n).padStart(2, '0');
  const toMin = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : NaN; };
  const toTime = n => pad(Math.floor(n / 60)) + ':' + pad(n % 60);

  /* Rows of the school day. The longest day runs from start to end; shorter days finish earlier. */
  function bellTimes(day) {
    const periods = Math.max(...day.periodsPerDay);
    const breaks = day.breaks.filter(b => b.afterPeriod >= 1 && b.afterPeriod < periods);
    const breakTotal = breaks.reduce((a, b) => a + b.minutes, 0);
    const start = toMin(day.start);
    const length = (toMin(day.end) - start - day.registrationMinutes - breakTotal) / periods;
    const rows = [];
    let t = start;
    const push = (type, label, mins, index) => {
      rows.push({ type, label, start: toTime(Math.round(t)), end: toTime(Math.round(t + mins)), index });
      t += mins;
    };
    if (day.registrationMinutes > 0) push('registration', 'Registration', day.registrationMinutes);
    for (let p = 0; p < periods; p++) {
      push('period', 'Period ' + (p + 1), length, p);
      breaks.filter(b => b.afterPeriod === p + 1).forEach(b => push('break', b.name, b.minutes));
    }
    return { rows, periodMinutes: length };
  }

  const cycleLength = day => day.periodsPerDay.reduce((a, b) => a + b, 0);

  /* Share the periods of a week between curriculum slots in proportion to CAPS hours
     (largest remainder, so the total is exactly one full week). */
  function allocate(slots, cycle) {
    const total = slots.reduce((a, s) => a + s.hours, 0);
    const raw = slots.map((s, i) => ({ id: s.id, i, exact: s.hours * cycle / total, priority: s.priority || 0 }));
    const out = {};
    raw.forEach(r => { out[r.id] = Math.floor(r.exact); });
    let left = cycle - raw.reduce((a, r) => a + Math.floor(r.exact), 0);
    raw.sort((a, b) => (b.exact % 1) - (a.exact % 1) || b.priority - a.priority || a.i - b.i);
    for (let k = 0; left > 0; k++, left--) out[raw[k % raw.length].id]++;
    return out;
  }

  const phaseOf = (data, grade) => Object.values(data.curriculum).find(p => p.grades.includes(grade));

  function lessonPeriods(data) {
    const cycle = cycleLength(data.day);
    const cache = new Map();
    const out = {};
    for (const l of data.lessons) {
      if (l.periods != null) { out[l.id] = l.periods; continue; }
      const phase = phaseOf(data, l.grade);
      if (phase && !cache.has(phase)) cache.set(phase, allocate(phase.slots, cycle));
      out[l.id] = (phase && cache.get(phase)[l.slot]) || 0;
    }
    return out;
  }

  /* [id, name, short, department] */
  const SUBJECTS = [
    ['ENGHL', 'English Home Language', 'EngHL', 'English'],
    ['AFRFAL', 'Afrikaans First Additional Language', 'AfrFAL', 'Afrikaans'],
    ['MATH', 'Mathematics', 'Maths', 'Mathematics'],
    ['MLIT', 'Mathematical Literacy', 'MathLit', 'Mathematics'],
    ['LO', 'Life Orientation', 'LO', 'Life Orientation'],
    ['NS', 'Natural Sciences', 'NatSci', 'Sciences'],
    ['SS', 'Social Sciences', 'SocSci', 'Humanities'],
    ['TECH', 'Technology', 'Tech', 'Technology'],
    ['EMS', 'Economic and Management Sciences', 'EMS', 'Commerce'],
    ['CA', 'Creative Arts', 'CrArts', 'Arts'],
    ['PHSC', 'Physical Sciences', 'PhySci', 'Sciences'],
    ['LFSC', 'Life Sciences', 'LifeSci', 'Sciences'],
    ['ACC', 'Accounting', 'Acc', 'Commerce'],
    ['BUS', 'Business Studies', 'BusSt', 'Commerce'],
    ['ECON', 'Economics', 'Econ', 'Commerce'],
    ['HIST', 'History', 'Hist', 'Humanities'],
    ['GEOG', 'Geography', 'Geog', 'Humanities'],
    ['TOUR', 'Tourism', 'Tour', 'Services'],
    ['CONS', 'Consumer Studies', 'ConsSt', 'Services'],
    ['CAT', 'Computer Applications Technology', 'CAT', 'Technology'],
    ['IT', 'Information Technology', 'IT', 'Technology'],
    ['EGD', 'Engineering Graphics and Design', 'EGD', 'Technology']
  ];

  /* Weekly hours from the CAPS time allocation (27.5 hours in both phases). */
  function curriculum() {
    const s = (id, name, hours, priority) => ({ id, name, hours, priority: priority || 0 });
    return {
      senior: {
        name: 'Senior Phase', grades: [8, 9],
        slots: [s('HL', 'Home Language', 5, 1), s('FAL', 'First Additional Language', 4), s('MATH', 'Mathematics', 4.5, 2),
          s('NS', 'Natural Sciences', 3), s('SS', 'Social Sciences', 3), s('TECH', 'Technology', 2),
          s('EMS', 'Economic and Management Sciences', 2), s('LO', 'Life Orientation', 2), s('CA', 'Creative Arts', 2)]
      },
      fet: {
        name: 'FET Phase', grades: [10, 11, 12],
        slots: [s('HL', 'Home Language', 4.5), s('FAL', 'First Additional Language', 4.5), s('MATH', 'Mathematics / Mathematical Literacy', 4.5, 2),
          s('LO', 'Life Orientation', 2), s('E1', 'Elective 1', 4), s('E2', 'Elective 2', 4), s('E3', 'Elective 3', 4)]
      }
    };
  }

  /* Invented sample surnames: replace them with your own staff. */
  const SURNAMES = ('Dlamini Nkosi Botha Naidoo Mokoena Pillay Khumalo Van_Wyk Ndlovu Jacobs Mahlangu Pretorius Sithole Adams ' +
    'Molefe Du_Plessis Zulu Govender Mthembu Smith Radebe Fortuin Mabaso Coetzee Ngcobo Petersen Tshabalala Venter Maluleke ' +
    'Isaacs Cele Kruger Baloyi Moodley Zwane Meyer Phiri Hendricks Modise Steyn Shabalala Daniels Mkhize Nel Sibiya Abrahams ' +
    'Motaung Fourie Ntuli Williams Vilakazi Swart Mashaba Arendse Gumede Louw Seabi October Qwabe Marais').split(' ').map(s => s.replace('_', ' '));

  /* Lessons that take every class of a grade (subject choice blocks), and their weekly periods per grade. */
  function wholeGrade(data, periods) {
    const size = {};
    data.classes.forEach(c => { size[c.grade] = (size[c.grade] || 0) + 1; });
    const ids = new Map(), total = {};
    for (const l of data.lessons) if (l.classes.length > 1 && l.classes.length === size[l.grade]) {
      ids.set(l.id, l.grade);
      total[l.grade] = (total[l.grade] || 0) + periods[l.id];
    }
    return { ids, total };
  }

  const MAX_PERIODS = 35; /* about 87% of a 40-period week (PAM: 85-90% for secondary post level 1) */

  /* A teacher serves at most one kind of whole-grade choice block (say Elective block 1 in Grades 10-12).
     Different blocks can then run at the same time in different grades; without this the week cannot fit. */
  const lineOf = l => (l.classes.length > 2 ? l.slot : null);

  /* Give every session without a teacher a sample teacher from the subject's department.
     The same class keeps the same teacher for all periods of a subject, since a lesson holds one teacher per group. */
  function staff(data, departments) {
    const periods = lessonPeriods(data);
    const whole = wholeGrade(data, periods);
    const cycle = cycleLength(data.day);
    const most = Math.min(MAX_PERIODS, Math.floor(cycle * MAX_PERIODS / 40));
    /* While a grade is not in a whole-grade block, all its classes need their teachers in the same few periods. */
    const fitsGrade = (p, it, n) => {
      const g = it.grade;
      if (!whole.total[g]) return true;
      /* Class-by-class lessons in at most two blocked grades: each extra one ties more block
         timetables together, and short or uneven weeks then become impossible to solve. */
      if (!whole.ids.has(it.l.id) && p.fet && p.fet.size >= 2 && !p.fet.has(g)) return false;
      const mine = (p.grade[g] || 0) + n;
      const blocksWithMe = (p.blocks[g] || 0) + (whole.ids.has(it.l.id) ? n : 0);
      return mine + whole.total[g] - blocksWithMe <= cycle - 2;
    };
    const byDept = new Map();
    for (const l of data.lessons) for (const s of l.sessions) {
      if (s.teacher) continue;
      const d = departments[s.subject] || s.subject;
      if (!byDept.has(d)) byDept.set(d, []);
      byDept.get(d).push({ s, l, n: periods[l.id], grade: l.grade });
    }
    let next = data.teachers.length;
    const taken = new Set(data.teachers.map(t => t.id));
    for (const [, items] of byDept) {
      const pool = [];
      const hire = () => {
        const name = String.fromCharCode(65 + (next * 7) % 26) + '. ' + SURNAMES[next % SURNAMES.length] + (next >= SURNAMES.length ? ' ' + (next + 1) : '');
        do next++; while (taken.has('T' + pad(next)));
        const t = { load: 0, grade: {}, blocks: {}, t: { id: 'T' + pad(next), name, subjects: [], maxPeriods: most, unavailable: [] } };
        pool.push(t);
        data.teachers.push(t.t);
        return t;
      };
      /* Block groups first, so they share as few teachers as possible; class lessons then fill the gaps. */
      items.sort((a, b) => !!lineOf(b.l) - !!lineOf(a.l) || b.grade - a.grade || a.s.subject.localeCompare(b.s.subject));
      for (const it of items) {
        let t = pool.filter(p => p.load + it.n <= most - 2 && !it.l.sessions.some(o => o.teacher === p.t.id) && (!lineOf(it.l) || !p.line || p.line === lineOf(it.l)) && fitsGrade(p, it, it.n))
          .sort((a, b) => b.load - a.load || b.t.subjects.includes(it.s.subject) - a.t.subjects.includes(it.s.subject))[0];
        if (!t) t = hire();
        t.load += it.n;
        t.grade[it.grade] = (t.grade[it.grade] || 0) + it.n;
        if (!whole.ids.has(it.l.id) && whole.total[it.grade]) (t.fet = t.fet || new Set()).add(it.grade);
        if (whole.ids.has(it.l.id)) t.blocks[it.grade] = (t.blocks[it.grade] || 0) + it.n;
        t.line = t.line || lineOf(it.l);
        if (!t.t.subjects.includes(it.s.subject)) t.t.subjects.push(it.s.subject);
        it.s.teacher = t.t.id;
      }
    }
  }

  function defaultData() {
    const data = {
      format: FORMAT, formatVersion: 1, revision: 1,
      school: { name: 'Sample High School', year: 2027 },
      day: {
        days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        periodsPerDay: [8, 8, 8, 8, 8], start: '07:45', end: '14:30', registrationMinutes: 15,
        breaks: [{ name: 'First break', afterPeriod: 3, minutes: 30 }, { name: 'Second break', afterPeriod: 6, minutes: 30 }]
      },
      subjects: SUBJECTS.map(([id, name, short]) => ({ id, name, short })),
      curriculum: curriculum(),
      teachers: [], classes: [], lessons: [], timetable: null
    };
    const lesson = (id, grade, classes, slot, label, subjects) =>
      data.lessons.push({ id, grade, classes, slot, label, periods: null, sessions: subjects.map(([subject, group]) => ({ subject, group: group || '', teacher: null })) });

    for (let grade = 8; grade <= 12; grade++) {
      const ids = LETTERS.map(l => grade + l);
      LETTERS.forEach(l => data.classes.push({ id: grade + l, grade, name: 'Grade ' + grade + l }));
      if (grade <= 9) {
        for (const c of ids) {
          for (const [slot, subject] of [['HL', 'ENGHL'], ['FAL', 'AFRFAL'], ['MATH', 'MATH'], ['NS', 'NS'], ['SS', 'SS'], ['TECH', 'TECH'], ['EMS', 'EMS'], ['LO', 'LO']])
            lesson(c + '-' + slot, grade, [c], slot, data.subjects.find(s => s.id === subject).name, [[subject]]);
        }
        /* Creative Arts: pairs of classes split into two art forms at the same time. */
        for (const [a, b] of [['A', 'B'], ['C', 'D'], ['E', 'F']])
          lesson(grade + a + b + '-CA', grade, [grade + a, grade + b], 'CA', 'Creative Arts', [['CA', 'Visual Art'], ['CA', 'Performing Arts']]);
        lesson(grade + 'G-CA', grade, [grade + 'G'], 'CA', 'Creative Arts', [['CA']]);
      } else {
        for (const c of ids) {
          lesson(c + '-HL', grade, [c], 'HL', 'English Home Language', [['ENGHL']]);
          lesson(c + '-FAL', grade, [c], 'FAL', 'Afrikaans First Additional Language', [['AFRFAL']]);
          lesson(c + '-LO', grade, [c], 'LO', 'Life Orientation', [['LO']]);
        }
        /* Whole-grade choice blocks: every learner goes to one of the groups running at the same time. */
        const block = (slot, label, list) => {
          const subjects = [];
          for (const [subject, n] of list) for (let i = 1; i <= n; i++) subjects.push([subject, n > 1 ? 'Group ' + i : '']);
          lesson(grade + '-' + slot, grade, ids.slice(), slot, label, subjects);
        };
        block('MATH', 'Maths / Maths Lit', [['MATH', 4], ['MLIT', 3]]);
        block('E1', 'Elective block 1', [['PHSC', 3], ['ACC', 2], ['HIST', 1], ['TOUR', 1]]);
        block('E2', 'Elective block 2', [['LFSC', 3], ['BUS', 2], ['CONS', 1], ['CAT', 1]]);
        block('E3', 'Elective block 3', [['GEOG', 3], ['ECON', 2], ['IT', 1], ['EGD', 1]]);
      }
    }
    staff(data, Object.fromEntries(SUBJECTS.map(s => [s[0], s[3]])));
    return data;
  }

  /* Fill groups that have no teacher with sample staff, leaving existing assignments alone. */
  function assignMissing(data) {
    const known = new Set(data.teachers.map(t => t.id));
    for (const l of data.lessons) for (const s of l.sessions) if (!known.has(s.teacher)) s.teacher = null;
    staff(data, Object.fromEntries(SUBJECTS.map(x => [x[0], x[3]])));
  }

  /* Problems that stop a timetable from being generated. Also guards imported files. */
  function check(data) {
    const errors = [];
    if (!data || data.format !== FORMAT) return ['This is not a school timetable data file.'];
    for (const k of ['subjects', 'teachers', 'classes', 'lessons']) if (!Array.isArray(data[k])) return ['The file is missing its list of ' + k + '.'];
    const d = data.day;
    if (!d || !Array.isArray(d.days) || !Array.isArray(d.periodsPerDay) || !Array.isArray(d.breaks) || d.days.length !== d.periodsPerDay.length || !d.days.length)
      return ['The school day settings are incomplete.'];
    if (!data.school || !data.curriculum) return ['The file is missing its school or curriculum section.'];
    if (d.periodsPerDay.some(n => !Number.isInteger(n) || n < 0 || n > 20) || Math.max(...d.periodsPerDay) < 1) return ['Periods per day must be whole numbers from 0 to 20, with at least one teaching day.'];
    if (!(bellTimes(d).periodMinutes >= 5)) errors.push('Start time, end time, registration and breaks leave less than 5 minutes per period.');

    const subjects = new Set(data.subjects.map(s => s.id));
    const teachers = new Map(data.teachers.map(t => [t.id, t]));
    const classes = new Set(data.classes.map(c => c.id));
    if (teachers.size !== data.teachers.length) errors.push('Two teachers have the same ID.');
    if (classes.size !== data.classes.length) errors.push('Two classes have the same ID.');
    if (new Set(data.lessons.map(l => l.id)).size !== data.lessons.length) errors.push('Two lessons have the same ID.');

    const periods = lessonPeriods(data);
    const cycle = cycleLength(d);
    const classLoad = new Map(), teacherLoad = new Map();
    for (const l of data.lessons) {
      const where = 'Lesson ' + l.id + ': ';
      if (!l.classes.length) errors.push(where + 'no classes chosen.');
      if (new Set(l.classes).size !== l.classes.length) errors.push(where + 'a class is listed twice.');
      if (!l.sessions.length) errors.push(where + 'no subject groups.');
      if (!Number.isInteger(periods[l.id]) || periods[l.id] < 0) errors.push(where + 'periods per week must be a whole number.');
      for (const c of l.classes) {
        if (!classes.has(c)) errors.push(where + 'class ' + c + ' does not exist.');
        classLoad.set(c, (classLoad.get(c) || 0) + periods[l.id]);
      }
      const seen = new Set();
      for (const s of l.sessions) {
        if (!subjects.has(s.subject)) errors.push(where + 'unknown subject ' + s.subject + '.');
        if (!teachers.has(s.teacher)) { errors.push(where + 'a group has no teacher.'); continue; }
        if (seen.has(s.teacher)) errors.push(where + teachers.get(s.teacher).name + ' is given two groups at once.');
        seen.add(s.teacher);
        teacherLoad.set(s.teacher, (teacherLoad.get(s.teacher) || 0) + periods[l.id]);
      }
    }
    if (errors.length) return errors;
    const whole = wholeGrade(data, periods);
    for (const grade of Object.keys(whole.total).map(Number)) for (const t of data.teachers) {
      let mine = 0, blocksWithout = whole.total[grade], involved = false;
      for (const l of data.lessons) {
        if (l.grade !== grade || !l.sessions.some(x => x.teacher === t.id)) continue;
        involved = true;
        mine += periods[l.id];
        if (whole.ids.has(l.id)) blocksWithout -= periods[l.id];
      }
      if (involved && mine + blocksWithout > cycle) errors.push(t.name + ' has too much Grade ' + grade + ' teaching: ' + mine + ' periods, but only ' + (cycle - blocksWithout) +
        ' are free of choice blocks that they are not part of. Share the Grade ' + grade + ' classes with another teacher.');
    }
    for (const [c, n] of classLoad) if (n > cycle) errors.push('Class ' + c + ' needs ' + n + ' periods but the week only has ' + cycle + '.');
    for (const [id, n] of teacherLoad) {
      const t = teachers.get(id);
      const away = new Set((t.unavailable || []).filter(([a, p]) => a < d.days.length && p < d.periodsPerDay[a]).map(String)).size;
      const limit = Math.min(t.maxPeriods, cycle - away);
      if (n > limit) errors.push(t.name + ' has ' + n + ' periods but can teach at most ' + limit + '.');
    }
    return errors;
  }

  /* Independent check of a finished timetable. Returns a list of broken rules. */
  function verify(data) {
    if (!data.timetable) return ['No timetable has been generated.'];
    const errors = [], used = new Map(), count = {};
    const lessons = new Map(data.lessons.map(l => [l.id, l]));
    const teachers = new Map(data.teachers.map(t => [t.id, t]));
    for (const p of data.timetable.placements) {
      const l = lessons.get(p.lesson);
      if (!l || !(p.period >= 0 && p.period < data.day.periodsPerDay[p.day])) { errors.push('Invalid placement for ' + p.lesson + '.'); continue; }
      count[l.id] = (count[l.id] || 0) + 1;
      const when = data.day.days[p.day] + ' period ' + (p.period + 1);
      for (const key of [...l.classes.map(c => 'Class ' + c), ...l.sessions.map(s => 'Teacher ' + ((teachers.get(s.teacher) || {}).name || s.teacher))]) {
        if (used.has(key + '|' + when)) errors.push(key + ' is double-booked on ' + when + '.');
        used.set(key + '|' + when, l.id);
      }
      for (const s of l.sessions) {
        const t = teachers.get(s.teacher);
        if (t && (t.unavailable || []).some(u => u[0] === p.day && u[1] === p.period)) errors.push(t.name + ' is unavailable on ' + when + '.');
      }
    }
    const periods = lessonPeriods(data);
    for (const l of data.lessons) if ((count[l.id] || 0) !== periods[l.id]) errors.push('Lesson ' + l.id + ' has ' + (count[l.id] || 0) + ' of ' + periods[l.id] + ' periods.');
    return errors;
  }

  /* grid[day][period] = list of {lesson, sessions} seen by one class or one teacher. */
  function grid(data, kind, id) {
    const out = data.day.periodsPerDay.map(n => Array.from({ length: n }, () => []));
    const lessons = new Map(data.lessons.map(l => [l.id, l]));
    for (const p of (data.timetable ? data.timetable.placements : [])) {
      const l = lessons.get(p.lesson);
      if (!l || !out[p.day] || !out[p.day][p.period]) continue;
      const sessions = kind === 'class' ? (l.classes.includes(id) ? l.sessions : []) : l.sessions.filter(s => s.teacher === id);
      if (sessions.length) out[p.day][p.period].push({ lesson: l, sessions });
    }
    return out;
  }

  /* Text lines for one timetable cell. */
  function cellLines(data, kind, entries) {
    const short = id => (data.subjects.find(s => s.id === id) || {}).short || id;
    const who = id => (data.teachers.find(t => t.id === id) || {}).name || '?';
    const lines = [];
    for (const { lesson, sessions } of entries) {
      if (kind === 'teacher') {
        const cls = lesson.classes.length > 2 ? 'Gr ' + lesson.grade + ' block' : lesson.classes.join(' + ');
        for (const s of sessions) lines.push(short(s.subject), cls + (s.group ? ' · ' + s.group : ''));
      } else if (sessions.length === 1) lines.push(short(sessions[0].subject), who(sessions[0].teacher));
      else {
        /* Groups of one subject are told apart by teacher; a choice block by its subjects. */
        const subjects = [...new Set(sessions.map(s => short(s.subject)))];
        lines.push(lesson.label, (subjects.length > 1 ? subjects : sessions.map(s => who(s.teacher))).join(' / '));
      }
    }
    return lines;
  }

  Object.assign(TT, { FORMAT, LETTERS, MAX_PERIODS, bellTimes, cycleLength, allocate, lessonPeriods, phaseOf, defaultData, assignMissing, check, verify, grid, cellLines, toMin });
  if (typeof module !== 'undefined') module.exports = TT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
