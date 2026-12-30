/* Timetable generator.
   Every class always has exactly one thing (a lesson or a free period) in every slot, so classes can
   never clash. The only move is to swap the contents of two slots for a class, taking along any other
   classes tied to it by a shared lesson. Simulated annealing then removes teacher clashes, and finally
   spreads each subject across the week. */
(function (root) {
  'use strict';
  const TT = root.TT || (root.TT = {});

  function rng(seed) {
    let a = seed >>> 0 || 1;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function prepare(data) {
    const days = data.day.periodsPerDay;
    const slots = [];
    days.forEach((n, d) => { for (let p = 0; p < n; p++) slots.push({ day: d, period: p }); });
    const periods = TT.lessonPeriods(data);
    const classIndex = new Map(data.classes.map((c, i) => [c.id, i]));
    const teacherIndex = new Map(data.teachers.map((t, i) => [t.id, i]));
    const teachingDays = days.filter(n => n > 0).length;
    const lessons = data.lessons.filter(l => periods[l.id] > 0).map(l => ({
      id: l.id, n: periods[l.id],
      classes: l.classes.map(c => classIndex.get(c)),
      teachers: l.sessions.map(s => teacherIndex.get(s.teacher)),
      maxPerDay: Math.max(1, Math.ceil(periods[l.id] / teachingDays))
    }));
    const away = data.teachers.map(t => {
      const row = new Uint8Array(slots.length);
      for (const [d, p] of (t.unavailable || [])) slots.forEach((x, i) => { if (x.day === d && x.period === p) row[i] = 1; });
      return row;
    });
    return { slots, lessons, away, classes: data.classes.length, teachers: data.teachers.length, days: days.length };
  }

  /* Put shared lessons in first so all their classes get the same slots. */
  function initial(m, rand) {
    const S = m.slots.length;
    const order = m.lessons.map((l, i) => i).sort((a, b) => m.lessons[b].classes.length - m.lessons[a].classes.length || rand() - 0.5);
    const cell = Array.from({ length: m.classes }, () => new Int32Array(S).fill(-1));
    for (const i of order) {
      const l = m.lessons[i];
      const free = [];
      for (let s = 0; s < S; s++) if (l.classes.every(c => cell[c][s] < 0)) free.push([s, rand()]);
      if (free.length < l.n) return null;
      free.sort((a, b) => a[1] - b[1]);
      for (let k = 0; k < l.n; k++) for (const c of l.classes) cell[c][free[k][0]] = i;
    }
    return cell;
  }

  function anneal(m, cell, rand, maxSteps) {
    const S = m.slots.length, L = m.lessons;
    const day = Int32Array.from(m.slots, s => s.day);
    const load = Array.from({ length: m.teachers }, () => new Int32Array(S));
    const perDay = L.map(() => new Int32Array(m.days));
    const at = L.map(() => new Set());
    for (let c = 0; c < m.classes; c++) for (let s = 0; s < S; s++) if (cell[c][s] >= 0) at[cell[c][s]].add(s);

    let hard = 0, soft = 0;
    const weight = Array.from({ length: m.teachers }, () => new Float64Array(S).fill(1));
    let dCost = 0;
    const change = (t, s, delta) => {
      const before = load[t][s], after = before + delta;
      load[t][s] = after;
      const h = (m.away[t][s] ? after : Math.max(0, after - 1)) - (m.away[t][s] ? before : Math.max(0, before - 1));
      hard += h; dCost += h * weight[t][s];
    };
    const changeDay = (i, d, delta) => {
      const max = L[i].maxPerDay, before = perDay[i][d], after = before + delta;
      perDay[i][d] = after;
      const x = Math.max(0, after - max) - Math.max(0, before - max);
      soft += x; dCost += x * 0.3;
    };
    L.forEach((l, i) => { for (const s of at[i]) { for (const t of l.teachers) change(t, s, 1); changeDay(i, day[s], 1); } });

    const inSet = new Uint8Array(m.classes), set = [];
    const fromA = [], fromB = [];
    const move = (i, from, to) => {
      for (const t of L[i].teachers) { change(t, from, -1); change(t, to, 1); }
      changeDay(i, day[from], -1); changeDay(i, day[to], 1);
      at[i].delete(from); at[i].add(to);
    };
    /* Swap slots a and b for class c and everything tied to it. Returns false if nothing would change. */
    const swap = (c, a, b) => {
      set.length = 0; set.push(c); inSet[c] = 1; fromA.length = 0; fromB.length = 0;
      for (let k = 0; k < set.length; k++) {
        const x = set[k];
        for (let side = 0; side < 2; side++) {
          const i = cell[x][side ? b : a];
          if (i < 0) continue;
          const list = side ? fromB : fromA;
          if (list.includes(i)) continue;
          list.push(i);
          for (const y of L[i].classes) if (!inSet[y]) { inSet[y] = 1; set.push(y); }
        }
      }
      let changed = false;
      for (const x of set) {
        inSet[x] = 0;
        const va = cell[x][a], vb = cell[x][b];
        if (va !== vb) { cell[x][a] = vb; cell[x][b] = va; changed = true; }
      }
      if (!changed) return false;
      for (const i of fromA) if (!fromB.includes(i)) move(i, a, b);
      for (const i of fromB) if (!fromA.includes(i)) move(i, b, a);
      return true;
    };

    /* Lessons that are part of a clash right now; most moves start from one of these. */
    let bad = [];
    const findBad = () => {
      bad = [];
      L.forEach((l, i) => {
        for (const s of at[i]) if (l.teachers.some(t => load[t][s] > (m.away[t][s] ? 0 : 1))) bad.push([i, s]);
      });
    };

    let temperature = 1, step = 0, polish = 0;
    for (; step < maxSteps; step++) {
      if (step % 200 === 0) {
        if (hard) findBad();
        temperature = Math.max(0.08, temperature * 0.996);
      }
      if (step % 5000 === 4999 && hard) {
        /* Stuck clashes get heavier until the search is pushed away from them. */
        for (let t = 0; t < m.teachers; t++) for (let s = 0; s < S; s++) if (load[t][s] > (m.away[t][s] ? 0 : 1)) weight[t][s] += 0.4;
      }
      if (!hard && (!soft || polish++ > 300000)) break;

      let c, a;
      if (hard && bad.length && rand() < 0.8) {
        const [i, s] = bad[(rand() * bad.length) | 0];
        c = L[i].classes[(rand() * L[i].classes.length) | 0]; a = s;
      } else {
        c = (rand() * m.classes) | 0; a = (rand() * S) | 0;
      }
      const b = (rand() * S) | 0;
      if (a === b) continue;
      const hardBefore = hard;
      dCost = 0;
      if (!swap(c, a, b)) continue;
      const delta = dCost;
      const reject = !hardBefore ? (hard > 0 || delta > 0) : (delta > 0 && rand() >= Math.exp(-delta / temperature));
      if (reject) swap(c, a, b);
    }
    return { hard, soft, steps: step, at };
  }

  /* Returns {ok, errors, timetable}. The same data and seed always give the same timetable. */
  function generate(data, options) {
    const errors = TT.check(data);
    if (errors.length) return { ok: false, errors, timetable: null };
    const { seed = 1, restarts = 3, maxSteps = 4000000 } = options || {};
    const m = prepare(data);
    let best = Infinity;
    for (let k = 0; k < restarts; k++) {
      const rand = rng(seed + k * 7919);
      let cell = null;
      for (let i = 0; i < 200 && !cell; i++) cell = initial(m, rand);
      if (!cell) return { ok: false, timetable: null, errors: ['The shared lessons cannot be fitted into the week together. Reduce their periods or share them between fewer classes.'] };
      const r = anneal(m, cell, rand, maxSteps);
      if (r.hard) { best = Math.min(best, r.hard); continue; }
      const placements = [];
      r.at.forEach((set, i) => { for (const s of set) placements.push({ lesson: m.lessons[i].id, day: m.slots[s].day, period: m.slots[s].period }); });
      placements.sort((a, b) => a.day - b.day || a.period - b.period || (a.lesson < b.lesson ? -1 : a.lesson > b.lesson ? 1 : 0));
      return { ok: true, errors: [], timetable: { seed, placements }, steps: r.steps, crowded: r.soft };
    }
    return {
      ok: false, timetable: null,
      errors: ['A timetable with no clashes was not found (' + best + ' teacher clashes left). Try another seed, give the busiest teachers fewer periods, or remove some "unavailable" times.']
    };
  }

  TT.generate = generate;
  if (typeof module !== 'undefined') module.exports = TT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
