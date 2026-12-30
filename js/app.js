/* The browser interface. All values shown from data are escaped, since files may come from anyone. */
(function () {
  'use strict';
  const TT = window.TT;
  const KEY = 'za-timetable';
  const TABS = [['view', 'Timetables'], ['day', 'School day'], ['subjects', 'Subjects'], ['teachers', 'Teachers'], ['lessons', 'Classes & lessons'], ['files', 'Export & import']];
  const $ = s => document.querySelector(s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ui = { tab: 'view', kind: 'class', id: '8A', grade: 8, seed: 1, busy: false, message: [], exported: false };
  let data = load();

  function load() {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) return TT.fromJSON(saved);
    } catch (e) { /* unreadable or blocked storage: start from the sample */ }
    return TT.defaultData();
  }
  function save() {
    try { localStorage.setItem(KEY, TT.toJSON(data)); } catch (e) { ui.message = ['This browser could not save your changes. Export a ZIP to keep them.']; }
  }

  /* Every edit goes through here. Anything that moves lessons throws the old timetable away. */
  function changed(keepTimetable) {
    if (ui.exported) { data.revision++; ui.exported = false; }
    if (!keepTimetable) data.timetable = null;
    ui.message = [];
    save();
    render();
  }

  const option = (value, label, selected) => `<option value="${esc(value)}"${String(value) === String(selected) ? ' selected' : ''}>${esc(label)}</option>`;
  const field = (label, act, value, type, extra) => `<label>${esc(label)}<input type="${type || 'text'}" data-act="${act}" value="${esc(value)}" ${extra || ''}></label>`;
  const teacherLoad = () => {
    const periods = TT.lessonPeriods(data), load = {};
    data.lessons.forEach(l => l.sessions.forEach(s => { load[s.teacher] = (load[s.teacher] || 0) + periods[l.id]; }));
    return load;
  };

  const VIEWS = {
    view() {
      const list = ui.kind === 'class' ? data.classes : data.teachers;
      if (!list.some(x => x.id === ui.id)) ui.id = list.length ? list[0].id : '';
      let html = `<div class="card"><div class="row">
        <button class="primary" data-act="generate" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Generating…' : data.timetable ? 'Generate again' : 'Generate timetable'}</button>
        ${field('Seed (another number gives another arrangement)', 'seed', ui.seed, 'number', 'min="1"')}
        </div><div class="row">
        <label>Show<select data-act="kind" aria-label="Show">${option('class', 'Class', ui.kind)}${option('teacher', 'Teacher', ui.kind)}</select></label>
        <label>${ui.kind === 'class' ? 'Class' : 'Teacher'}<select data-act="pick" aria-label="${ui.kind === 'class' ? 'Class' : 'Teacher'}">${list.map(x => option(x.id, x.name, ui.id)).join('')}</select></label>
        </div></div>`;
      if (!data.timetable) return html + '<div class="card">No timetable yet. Press <b>Generate timetable</b>.</div>';
      const grid = TT.grid(data, ui.kind, ui.id);
      /* One row per day and one column per period; registration and breaks are narrow columns. */
      const bells = TT.bellTimes(data.day).rows;
      const head = bells.map(r => r.type === 'period' ? `<th>${esc(r.label)}<small>${r.start} – ${r.end}</small></th>` : '<th class="gap"></th>').join('');
      const rows = data.day.days.map((day, d) => `<tr><th class="day">${esc(day)}</th>${bells.map(r => {
        if (r.type !== 'period') return d ? '' : `<td class="gap" rowspan="${data.day.days.length}"><span>${esc(r.label)} <small>${r.start} – ${r.end}</small></span></td>`;
        if (r.index >= data.day.periodsPerDay[d]) return '<td class="off"></td>';
        const lines = TT.cellLines(data, ui.kind, grid[d][r.index]);
        return `<td>${lines.map((l, i) => i % 2 ? `<small>${esc(l)}</small>` : `<b>${esc(l)}</b>`).join('')}</td>`;
      }).join('')}</tr>`).join('');
      const who = id => (data.teachers.find(t => t.id === id) || {}).name || '?';
      const sub = id => (data.subjects.find(s => s.id === id) || {}).name || id;
      const blocks = ui.kind === 'class' ? data.lessons.filter(l => l.classes.includes(ui.id) && l.sessions.length > 1)
        .map(l => `<p><b>${esc(l.label)}</b>: ${l.sessions.map(s => esc(`${sub(s.subject)}${s.group ? ' (' + s.group + ')' : ''}, ${who(s.teacher)}`)).join('; ')}</p>`).join('') : '';
      return html + `<div class="card scroll caps"><table class="week"><tr><th class="day"></th>${head}</tr>${rows}</table>${blocks}</div>`;
    },

    day() {
      const d = data.day, bells = TT.bellTimes(d);
      return `<div class="card"><h2>School</h2><div class="row">${field('School name', 'school.name', data.school.name)}${field('Year', 'school.year', data.school.year, 'number')}</div></div>
      <div class="card"><h2>School day</h2><div class="row">
        ${field('School starts', 'day.start', d.start, 'time')}${field('School ends', 'day.end', d.end, 'time')}
        ${field('Registration (minutes)', 'day.registrationMinutes', d.registrationMinutes, 'number', 'min="0" max="60"')}</div>
        <h3>Periods on each day</h3><div class="row">${d.days.map((n, i) => field(n, 'periods', d.periodsPerDay[i], 'number', `min="0" max="20" data-i="${i}"`)).join('')}</div>
        <h3>Breaks</h3>${d.breaks.map((b, i) => `<div class="row">${field('Name', 'break.name', b.name, 'text', `data-i="${i}"`)}
          ${field('After period', 'break.afterPeriod', b.afterPeriod, 'number', `min="1" data-i="${i}"`)}${field('Minutes', 'break.minutes', b.minutes, 'number', `min="1" data-i="${i}"`)}
          <button data-act="removeBreak" data-i="${i}">Remove</button></div>`).join('')}
        <button data-act="addBreak">Add break</button></div>
      <div class="card scroll"><h2>Bell times</h2><p class="mut">${TT.cycleLength(d)} periods a week of about ${Math.round(bells.periodMinutes)} minutes. CAPS allows 27.5 teaching hours; this gives ${(TT.cycleLength(d) * bells.periodMinutes / 60).toFixed(1)}.</p>
        <table>${bells.rows.map(r => `<tr><td>${r.start} – ${r.end}</td><td>${esc(r.label)}</td></tr>`).join('')}</table></div>`;
    },

    subjects() {
      const cycle = TT.cycleLength(data.day);
      return Object.entries(data.curriculum).map(([key, p]) => {
        const share = TT.allocate(p.slots, cycle);
        return `<div class="card scroll"><h2>${esc(p.name)} (Grades ${p.grades.join(', ')}): weekly time</h2><table><tr><th>Curriculum slot</th><th>CAPS hours</th><th>Periods a week</th></tr>
          ${p.slots.map((s, i) => `<tr><td>${esc(s.name)}</td><td><input type="number" step="0.5" min="0" data-act="hours" data-key="${esc(key)}" data-i="${i}" value="${s.hours}" aria-label="Hours for ${esc(s.name)}"></td><td>${share[s.id]}</td></tr>`).join('')}</table></div>`;
      }).join('') + `<div class="card scroll"><h2>Subjects</h2><p class="mut">Rename these to change languages, for example to isiZulu Home Language.</p>
        <table><tr><th>Name</th><th>Short name</th></tr>${data.subjects.map((s, i) => `<tr><td><input data-act="subject.name" data-i="${i}" value="${esc(s.name)}" aria-label="Name" size="40"></td><td><input data-act="subject.short" data-i="${i}" value="${esc(s.short)}" aria-label="Short name" size="10"></td></tr>`).join('')}</table>
        <p><button data-act="addSubject">Add subject</button></p></div>`;
    },

    teachers() {
      const load = teacherLoad(), d = data.day;
      const sub = id => (data.subjects.find(s => s.id === id) || {}).short || id;
      return `<div class="card scroll"><h2>Teachers (${data.teachers.length})</h2><p class="mut">The names are made-up samples. A secondary school teacher normally teaches 85-90% of the week.</p>
        <table><tr><th>Name</th><th>Subjects</th><th>Teaching</th><th>Most periods</th><th>Unavailable</th><th></th></tr>
        ${data.teachers.map((t, i) => `<tr><td><input data-act="teacher.name" data-i="${i}" value="${esc(t.name)}" aria-label="Name"></td>
          <td>${esc(t.subjects.map(sub).join(', '))}</td><td class="${(load[t.id] || 0) > t.maxPeriods ? 'bad' : ''}">${load[t.id] || 0}</td>
          <td><input type="number" min="0" data-act="teacher.max" data-i="${i}" value="${t.maxPeriods}" aria-label="Most periods"></td>
          <td class="away"><details data-teacher="${esc(t.id)}" ${ui.open === t.id ? 'open' : ''}><summary>${t.unavailable.length || 'none'}</summary>${d.days.map((day, di) => `<div>${esc(day.slice(0, 3))} ${Array.from({ length: d.periodsPerDay[di] }, (_, p) =>
            `<label><input type="checkbox" data-act="away" data-i="${i}" data-d="${di}" data-p="${p}" ${t.unavailable.some(u => u[0] === di && u[1] === p) ? 'checked' : ''}>${p + 1}</label>`).join('')}</div>`).join('')}</details></td>
          <td><button data-act="removeTeacher" data-i="${i}">Remove</button></td></tr>`).join('')}</table>
        <p><button data-act="addTeacher">Add teacher</button></p></div>`;
    },

    lessons() {
      const grades = [8, 9, 10, 11, 12], periods = TT.lessonPeriods(data), cycle = TT.cycleLength(data.day);
      const classes = data.classes.filter(c => c.grade === ui.grade);
      const lessons = data.lessons.map((l, i) => [l, i]).filter(([l]) => l.grade === ui.grade);
      return `<div class="card"><div class="row"><label>Grade<select data-act="grade" aria-label="Grade">${grades.map(g => option(g, 'Grade ' + g, ui.grade)).join('')}</select></label>
          <button data-act="addClass">Add a class to this grade</button><button data-act="assign">Give empty groups sample teachers</button></div>
        <div class="scroll"><table><tr><th>Class</th><th>Periods filled</th><th></th></tr>${classes.map(c => {
          const n = data.lessons.reduce((a, l) => a + (l.classes.includes(c.id) ? periods[l.id] : 0), 0);
          return `<tr><td>${esc(c.name)}</td><td class="${n > cycle ? 'bad' : ''}">${n} of ${cycle}</td><td><button data-act="removeClass" data-id="${esc(c.id)}">Remove</button></td></tr>`;
        }).join('')}</table></div></div>
        <p class="mut">A lesson happens at one time. List several classes to have them share it. Add several groups to run different subjects or teachers side by side. Leave periods empty to follow the CAPS hours.</p>
        ${lessons.map(([l, i]) => `<div class="card"><div class="row">
          ${field('Lesson', 'lesson.label', l.label, 'text', `data-i="${i}"`)}
          ${field('Classes (comma separated)', 'lesson.classes', l.classes.join(', '), 'text', `data-i="${i}" size="30"`)}
          ${field('Periods a week', 'lesson.periods', l.periods == null ? '' : l.periods, 'number', `data-i="${i}" min="0" placeholder="${periods[l.id]}"`)}
          <button data-act="removeLesson" data-i="${i}">Remove lesson</button></div>
          ${l.sessions.map((s, j) => `<div class="row">
            <select data-act="session.subject" data-i="${i}" data-j="${j}" aria-label="Subject">${data.subjects.map(x => option(x.id, x.name, s.subject)).join('')}</select>
            <input data-act="session.group" data-i="${i}" data-j="${j}" value="${esc(s.group)}" placeholder="Group (optional)" aria-label="Group" size="14">
            <select data-act="session.teacher" data-i="${i}" data-j="${j}" aria-label="Teacher">${option('', '— no teacher —', s.teacher || '')}${data.teachers.map(t => option(t.id, t.name, s.teacher)).join('')}</select>
            <button data-act="removeSession" data-i="${i}" data-j="${j}">Remove</button></div>`).join('')}
          <button data-act="addSession" data-i="${i}">Add group</button></div>`).join('')}
        <p><button data-act="addLesson">Add lesson</button></p>`;
    },

    files() {
      return `<div class="card"><h2>Share</h2><p>The ZIP holds the PDF, the data file and instructions. Anyone can read the PDF, or open the ZIP here to carry on editing.</p>
        ${data.timetable ? '' : '<p class="bad">No timetable has been generated, so the exports will only contain the lists.</p>'}
        <div class="row"><button class="primary" data-act="zip">Download ZIP bundle</button><button data-act="pdf">Download PDF</button><button data-act="json">Download data (JSON)</button></div>
        <p class="mut">Revision ${data.revision}. The number goes up when you edit after exporting, so copies can be told apart.</p></div>
        <div class="card"><h2>Open a file</h2><input type="file" accept=".json,.zip" data-act="open" aria-label="Open a timetable file"></div>
        <div class="card"><h2>Start again</h2><button data-act="reset">Restore the South African sample school</button></div>`;
    }
  };

  function status() {
    const errors = TT.check(data);
    const list = [...ui.message, ...errors];
    if (!list.length) return '';
    return `<div class="card bad">${list.slice(0, 8).map(e => `<p>${esc(e)}</p>`).join('')}${list.length > 8 ? `<p>…and ${list.length - 8} more.</p>` : ''}</div>`;
  }

  function render() {
    const active = document.activeElement, mark = active && active.dataset.act ? JSON.stringify(active.dataset) : null;
    $('#nav').innerHTML = TABS.map(([id, name]) => `<button data-tab="${id}" ${ui.tab === id ? 'aria-current="page"' : ''}>${esc(name)}</button>`).join('');
    let html;
    /* Half-edited or damaged data must not leave a blank page. */
    try { $('#status').innerHTML = status(); html = VIEWS[ui.tab](); }
    catch (e) { html = `<div class="card bad">This data cannot be shown (${esc(e.message)}). Restore the sample under Export &amp; import.</div>` + (ui.tab === 'files' ? VIEWS.files() : ''); }
    $('#view').innerHTML = html;
    if (mark) { const again = [...document.querySelectorAll('[data-act]')].find(el => JSON.stringify(el.dataset) === mark); if (again) again.focus(); }
  }

  function download(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const fileName = ext => (data.school.name + ' ' + data.school.year + ' r' + data.revision).replace(/[^\w]+/g, '-').toLowerCase() + ext;

  function generate() {
    const errors = TT.check(data);
    if (errors.length) { ui.message = []; return render(); }
    ui.busy = true; ui.message = [];
    render();
    const source = data, snapshot = TT.toJSON(data);
    const done = result => {
      ui.busy = false;
      if (data !== source || TT.toJSON(data) !== snapshot) ui.message = ['The data changed while generating. Press Generate again.'];
      else if (result.ok) { if (ui.exported) { data.revision++; ui.exported = false; } data.timetable = result.timetable; save(); }
      else ui.message = result.errors;
      render();
    };
    const here = () => setTimeout(() => done(TT.generate(source, { seed: ui.seed })), 30);
    /* Browsers do not allow workers on pages opened straight from disk. */
    try {
      const worker = new Worker('js/worker.js');
      worker.onmessage = e => { worker.terminate(); done(e.data); };
      worker.onerror = () => { worker.terminate(); here(); };
      worker.postMessage({ data: source, seed: ui.seed });
    } catch (e) { here(); }
  }

  async function open(file) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const next = TT.fromJSON(/\.zip$/i.test(file.name) ? await TT.unzipText(bytes, 'timetable.json') : new TextDecoder().decode(bytes));
      const errors = TT.check(next);
      /* Refuse files the screens cannot draw; lesser problems are listed after loading. */
      TT.lessonPeriods(next); TT.bellTimes(next.day);
      next.teachers.forEach(t => { if (!Array.isArray(t.unavailable) || !Array.isArray(t.subjects)) throw new Error('A teacher record is incomplete.'); });
      data = next;
      ui.exported = false;
      ui.message = data.timetable && !errors.length ? TT.verify(data).slice(0, 5) : [];
      ui.tab = 'view';
      save();
    } catch (e) { ui.message = ['Could not open that file: ' + e.message]; }
    render();
  }

  const newId = (prefix, list) => { let n = list.length + 1; while (list.some(x => x.id === prefix + n)) n++; return prefix + n; };
  const num = (v, fallback) => (v === '' || !Number.isFinite(+v) ? fallback : Math.max(0, Math.round(+v)));

  const CLICK = {
    generate,
    addBreak() { data.day.breaks.push({ name: 'Break', afterPeriod: 1, minutes: 15 }); changed(); },
    removeBreak(el) { data.day.breaks.splice(el.i, 1); changed(); },
    addSubject() { data.subjects.push({ id: newId('SUB', data.subjects), name: 'New subject', short: 'New' }); changed(true); },
    addTeacher() { data.teachers.push({ id: newId('T', data.teachers), name: 'New teacher', subjects: [], maxPeriods: TT.MAX_PERIODS, unavailable: [] }); changed(true); },
    removeTeacher(el) {
      const [t] = data.teachers.splice(el.i, 1);
      data.lessons.forEach(l => l.sessions.forEach(s => { if (s.teacher === t.id) s.teacher = null; }));
      changed();
    },
    /* A new class copies what another class in the grade does, and joins the grade's choice blocks. */
    addClass() {
      const have = data.classes.filter(c => c.grade === ui.grade);
      let letter = 0;
      while (data.classes.some(c => c.id === ui.grade + String.fromCharCode(65 + letter))) letter++;
      const id = ui.grade + String.fromCharCode(65 + letter);
      const model = have[have.length - 1];
      data.classes.push({ id, grade: ui.grade, name: 'Grade ' + id });
      if (model) for (const l of data.lessons.slice()) {
        if (!l.classes.includes(model.id)) continue;
        if (l.classes.length > 2) l.classes.push(id);
        else data.lessons.push({ id: newId('L', data.lessons), grade: ui.grade, classes: [id], slot: l.slot, label: l.label, periods: l.periods, sessions: [{ subject: l.sessions[0].subject, group: '', teacher: null }] });
      }
      changed();
    },
    removeClass(el) {
      data.classes = data.classes.filter(c => c.id !== el.id);
      data.lessons.forEach(l => { l.classes = l.classes.filter(c => c !== el.id); });
      data.lessons = data.lessons.filter(l => l.classes.length);
      changed();
    },
    assign() { TT.assignMissing(data); changed(); },
    addLesson() {
      const first = data.classes.find(c => c.grade === ui.grade);
      data.lessons.push({ id: newId('L', data.lessons), grade: ui.grade, classes: first ? [first.id] : [], slot: '', label: 'New lesson', periods: 1, sessions: [{ subject: data.subjects[0].id, group: '', teacher: null }] });
      changed();
    },
    removeLesson(el) { data.lessons.splice(el.i, 1); changed(); },
    addSession(el) { data.lessons[el.i].sessions.push({ subject: data.subjects[0].id, group: '', teacher: null }); changed(); },
    removeSession(el) { data.lessons[el.i].sessions.splice(el.j, 1); changed(); },
    zip() { download(fileName('.zip'), TT.zip(TT.bundleFiles(data)), 'application/zip'); ui.exported = true; },
    pdf() { download(fileName('.pdf'), TT.makePdf(data), 'application/pdf'); ui.exported = true; },
    json() { download(fileName('.json'), TT.toJSON(data), 'application/json'); ui.exported = true; },
    reset() {
      if (!confirm('Replace everything with the sample school? Export first if you want to keep your work.')) return;
      data = TT.defaultData(); ui.exported = false; ui.message = []; save(); render();
    }
  };

  const CHANGE = {
    seed(el, v) { ui.seed = num(v, 1) || 1; },
    kind(el, v) { ui.kind = v; render(); },
    pick(el, v) { ui.id = v; render(); },
    grade(el, v) { ui.grade = +v; render(); },
    open(el) { if (el.files[0]) open(el.files[0]); },
    'school.name'(el, v) { data.school.name = v; changed(true); },
    'school.year'(el, v) { data.school.year = num(v, data.school.year); changed(true); },
    'day.start'(el, v) { if (v) data.day.start = v; changed(true); },
    'day.end'(el, v) { if (v) data.day.end = v; changed(true); },
    'day.registrationMinutes'(el, v) { data.day.registrationMinutes = num(v, 0); changed(true); },
    periods(el, v) { data.day.periodsPerDay[el.i] = Math.min(20, num(v, 0)); changed(); },
    'break.name'(el, v) { data.day.breaks[el.i].name = v; changed(true); },
    'break.afterPeriod'(el, v) { data.day.breaks[el.i].afterPeriod = num(v, 1); changed(true); },
    'break.minutes'(el, v) { data.day.breaks[el.i].minutes = num(v, 15); changed(true); },
    hours(el, v) { const h = Math.max(0, +v || 0); data.curriculum[el.key].slots[el.i].hours = h; changed(); },
    'subject.name'(el, v) { data.subjects[el.i].name = v; changed(true); },
    'subject.short'(el, v) { data.subjects[el.i].short = v; changed(true); },
    'teacher.name'(el, v) { data.teachers[el.i].name = v; changed(true); },
    'teacher.max'(el, v) { data.teachers[el.i].maxPeriods = num(v, TT.MAX_PERIODS); changed(true); },
    away(el) {
      const t = data.teachers[el.i];
      t.unavailable = t.unavailable.filter(u => !(u[0] === +el.d && u[1] === +el.p));
      if (el.checked) t.unavailable.push([+el.d, +el.p]);
      ui.open = t.id;
      changed();
    },
    'lesson.label'(el, v) { data.lessons[el.i].label = v; changed(true); },
    'lesson.classes'(el, v) { data.lessons[el.i].classes = v.split(',').map(s => s.trim().toUpperCase()).filter(Boolean); changed(); },
    'lesson.periods'(el, v) { data.lessons[el.i].periods = num(v, null); changed(); },
    'session.subject'(el, v) { data.lessons[el.i].sessions[el.j].subject = v; tidySubjects(); changed(true); },
    'session.group'(el, v) { data.lessons[el.i].sessions[el.j].group = v; changed(true); },
    'session.teacher'(el, v) { data.lessons[el.i].sessions[el.j].teacher = v || null; tidySubjects(); changed(); }
  };

  /* A teacher's subject list follows what they have been given to teach. */
  function tidySubjects() {
    for (const t of data.teachers) {
      const mine = data.lessons.flatMap(l => l.sessions.filter(s => s.teacher === t.id).map(s => s.subject));
      if (mine.length) t.subjects = [...new Set(mine)];
    }
  }

  const info = el => Object.assign({}, el.dataset, { i: +el.dataset.i, j: +el.dataset.j, files: el.files, checked: el.checked });
  document.addEventListener('click', e => {
    const tab = e.target.closest('[data-tab]');
    if (tab) { ui.tab = tab.dataset.tab; return render(); }
    const el = e.target.closest('button[data-act]');
    if (el && CLICK[el.dataset.act]) CLICK[el.dataset.act](info(el));
  });
  document.addEventListener('change', e => {
    const el = e.target.closest('[data-act]');
    if (el && CHANGE[el.dataset.act]) CHANGE[el.dataset.act](info(el), el.value);
  });
  render();
})();
