/* Minimal PDF writer (A4 landscape, built-in Helvetica) and the timetable booklet. */
(function (root) {
  'use strict';
  const TT = root.TT || (root.TT = {});
  const W = 842, H = 595, M = 36;
  /* Helvetica advance widths for characters 32-126, in 1/1000 of the font size. */
  const WIDTHS = ('278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 ' +
    '1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 ' +
    '333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584').split(' ').map(Number);

  const clean = s => String(s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
  const width = (s, size, bold) => [...s].reduce((a, c) => a + (WIDTHS[c.charCodeAt(0) - 32] || 556), 0) * size * (bold ? 1.07 : 1) / 1000;

  function fit(s, size, bold, max) {
    s = clean(s);
    while (width(s, size, bold) > max && size > 5.5) size -= 0.5;
    if (width(s, size, bold) > max) {
      while (s && width(s + '...', size, bold) > max) s = s.slice(0, -1);
      s += '...';
    }
    return [s, size];
  }

  function wrap(s, size, max) {
    const lines = [];
    let line = '';
    for (const word of clean(s).split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && width(next, size) > max) { lines.push(line); line = word; } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  function Doc() {
    const pages = [];
    let ops;
    const esc = s => s.replace(/[\\()]/g, '\\$&');
    const n = v => +v.toFixed(2);
    return {
      page() { ops = []; pages.push(ops); },
      get pageCount() { return pages.length; },
      /* y is measured from the top of the page. */
      text(s, x, y, o) {
        o = o || {};
        const [t, size] = fit(s, o.size || 10, o.bold, o.max || W);
        if (o.center) x += (o.max - width(t, size, o.bold)) / 2;
        ops.push(`BT ${o.grey != null ? o.grey : 0} g /${o.bold ? 'F2' : 'F1'} ${size} Tf ${n(x)} ${n(H - y)} Td (${esc(t)}) Tj ET`);
      },
      rect(x, y, w, h, fill) {
        if (fill != null) ops.push(`${fill} g ${n(x)} ${n(H - y - h)} ${n(w)} ${n(h)} re f`);
        ops.push(`0.65 G 0.5 w ${n(x)} ${n(H - y - h)} ${n(w)} ${n(h)} re S`);
      },
      bytes() {
        const objects = [];
        const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
        objects.push('<< /Type /Catalog /Pages 2 0 R >>');
        objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
        objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
        objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
        pages.forEach((p, i) => {
          const body = p.join('\n');
          objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
          objects.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
        });
        /* Every character is below 256, so string length equals byte length. */
        let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
        const offsets = objects.map((o, i) => {
          const at = out.length;
          out += `${i + 1} 0 obj\n${o}\nendobj\n`;
          return at;
        });
        const xref = out.length;
        out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
        out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
        return Uint8Array.from(out, c => c.charCodeAt(0));
      }
    };
  }

  /* A table that continues onto new pages. cols: [{title, width}] */
  function table(doc, title, cols, rows) {
    let y;
    const total = cols.reduce((a, c) => a + c.width, 0);
    const scale = (W - 2 * M) / total;
    const head = () => {
      doc.page();
      doc.text(title, M, M + 10, { size: 16, bold: true });
      y = M + 26;
      let x = M;
      for (const c of cols) {
        doc.rect(x, y, c.width * scale, 18, 0.9);
        doc.text(c.title, x + 4, y + 12.5, { size: 9, bold: true, max: c.width * scale - 8 });
        x += c.width * scale;
      }
      y += 18;
    };
    head();
    for (const row of rows) {
      const cells = row.map((v, i) => wrap(v, 8.5, cols[i].width * scale - 8));
      const h = Math.max(1, ...cells.map(c => c.length)) * 11 + 6;
      if (y + h > H - M) head();
      let x = M;
      cells.forEach((lines, i) => {
        const w = cols[i].width * scale;
        doc.rect(x, y, w, h);
        lines.forEach((l, k) => doc.text(l, x + 4, y + 11 + k * 11, { size: 8.5, max: w - 8 }));
        x += w;
      });
      y += h;
    }
  }

  function weekPage(out, data, kind, id, title, subtitle, notes) {
    /* Timetable pages are printed in capitals. */
    const doc = Object.assign({}, out, { text: (s, x, y, o) => out.text(String(s).toUpperCase(), x, y, o) });
    doc.page();
    doc.text(title, M, M + 8, { size: 18, bold: true });
    doc.text(subtitle, M, M + 24, { size: 9, grey: 0.35, max: W - 2 * M });
    const { rows } = TT.bellTimes(data.day);
    const grid = TT.grid(data, kind, id);
    const top = M + 34, timeW = 86, colW = (W - 2 * M - timeW) / data.day.days.length;
    const noteH = notes.length * 9.5 + (notes.length ? 8 : 0);
    const thin = rows.filter(r => r.type !== 'period').length;
    const periodH = Math.min(52, (H - top - M - 18 - noteH - thin * 16) / (rows.length - thin));
    doc.rect(M, top, timeW, 18, 0.9);
    data.day.days.forEach((d, i) => {
      doc.rect(M + timeW + i * colW, top, colW, 18, 0.9);
      doc.text(d, M + timeW + i * colW, top + 12.5, { size: 10, bold: true, max: colW, center: true });
    });
    let y = top + 18;
    for (const r of rows) {
      const h = r.type === 'period' ? periodH : 16;
      doc.rect(M, y, timeW, h, r.type === 'period' ? null : 0.94);
      if (r.type === 'period') {
        doc.text(r.label, M + 5, y + h / 2 - 2, { size: 9, bold: true });
        doc.text(r.start + ' - ' + r.end, M + 5, y + h / 2 + 9, { size: 8, grey: 0.3 });
        data.day.days.forEach((_, d) => {
          const x = M + timeW + d * colW;
          const offDay = r.index >= data.day.periodsPerDay[d];
          doc.rect(x, y, colW, h, offDay ? 0.85 : null);
          if (offDay) return;
          const lines = TT.cellLines(data, kind, grid[d][r.index]);
          const lh = Math.min(11, (h - 4) / Math.max(2, lines.length));
          const first = y + h / 2 - (lines.length * lh) / 2 + lh * 0.8;
          lines.forEach((l, k) => doc.text(l, x + 3, first + k * lh, { size: k % 2 ? 7.5 : 9, bold: !(k % 2), max: colW - 6, center: true }));
        });
      } else {
        doc.rect(M + timeW, y, colW * data.day.days.length, h, 0.94);
        doc.text(r.start + ' - ' + r.end, M + 5, y + 11, { size: 8, grey: 0.3 });
        doc.text(r.label, M + timeW, y + 11, { size: 9, grey: 0.3, max: colW * data.day.days.length, center: true });
      }
      y += h;
    }
    notes.forEach((l, k) => doc.text(l, M, y + 14 + k * 9.5, { size: 7.5, grey: 0.25, max: W - 2 * M }));
  }

  function makePdf(data) {
    const doc = Doc();
    const subject = new Map(data.subjects.map(s => [s.id, s]));
    const teacher = new Map(data.teachers.map(t => [t.id, t]));
    const periods = TT.lessonPeriods(data);
    const names = id => (subject.get(id) || {}).name || id;
    const short = id => (subject.get(id) || {}).short || id;
    const stamp = `${data.school.name} · ${data.school.year} · revision ${data.revision}`;

    doc.page();
    doc.text(data.school.name, M, M + 20, { size: 28, bold: true, max: W - 2 * M });
    doc.text(`School timetable ${data.school.year} (revision ${data.revision})`, M, M + 44, { size: 14 });
    doc.text(`${data.classes.length} classes · ${data.teachers.length} teachers · ${TT.cycleLength(data.day)} periods a week`, M, M + 64, { size: 11, grey: 0.3 });
    let y = M + 96;
    doc.text('School day', M, y, { size: 13, bold: true });
    y += 8;
    for (const r of TT.bellTimes(data.day).rows) {
      doc.rect(M, y, 80, 17); doc.rect(M + 80, y, 120, 17);
      doc.text(r.start + ' - ' + r.end, M + 6, y + 12, { size: 9 });
      doc.text(r.label, M + 86, y + 12, { size: 9, max: 110 });
      y += 17;
    }
    let cy = M + 96;
    const cycle = TT.cycleLength(data.day);
    for (const phase of Object.values(data.curriculum)) {
      const x = M + 240, share = TT.allocate(phase.slots, cycle);
      doc.text(`${phase.name} (Grades ${phase.grades.join(', ')}): weekly time`, x, cy, { size: 13, bold: true });
      cy += 8;
      for (const s of phase.slots) {
        doc.rect(x, cy, 280, 15); doc.rect(x + 280, cy, 100, 15);
        doc.text(s.name, x + 6, cy + 11, { size: 8.5, max: 270 });
        doc.text(`${s.hours} h · ${share[s.id]} periods`, x + 286, cy + 11, { size: 8.5 });
        cy += 15;
      }
      cy += 26;
    }

    const lessonText = (l) => {
      const subs = [...new Set(l.sessions.map(s => short(s.subject)))].join('/');
      const who = l.sessions.length === 1 ? ' (' + ((teacher.get(l.sessions[0].teacher) || {}).name || '?') + ')' : '';
      return `${l.sessions.length === 1 ? subs : l.label + ': ' + subs} ${periods[l.id]}x${who}`;
    };
    table(doc, 'Classes', [{ title: 'Class', width: 60 }, { title: 'Subjects, periods per week and teacher', width: 700 }],
      data.classes.map(c => [c.name, data.lessons.filter(l => l.classes.includes(c.id)).map(lessonText).join(',  ')]));

    const load = id => data.lessons.reduce((a, l) => a + (l.sessions.some(s => s.teacher === id) ? periods[l.id] : 0), 0);
    const classesOf = id => [...new Set(data.lessons.filter(l => l.sessions.some(s => s.teacher === id))
      .map(l => l.classes.length > 2 ? 'Gr ' + l.grade + ' block' : l.classes.join('+')))].join(', ');
    table(doc, 'Teachers', [{ title: 'Teacher', width: 120 }, { title: 'Subjects', width: 260 }, { title: 'Classes', width: 310 }, { title: 'Periods', width: 70 }],
      data.teachers.map(t => [t.name, t.subjects.map(names).join(', '), classesOf(t.id), `${load(t.id)} of ${t.maxPeriods}`]));

    table(doc, 'Subjects', [{ title: 'Subject', width: 240 }, { title: 'Short', width: 70 }, { title: 'Grades', width: 100 }, { title: 'Teachers', width: 350 }],
      data.subjects.map(s => {
        const used = data.lessons.filter(l => l.sessions.some(x => x.subject === s.id));
        const who = new Set(used.flatMap(l => l.sessions.filter(x => x.subject === s.id).map(x => (teacher.get(x.teacher) || {}).name || '?')));
        return [s.name, s.short, [...new Set(used.map(l => l.grade))].sort((a, b) => a - b).join(', '), [...who].join(', ')];
      }));

    if (data.timetable) {
      for (const c of data.classes) {
        const notes = data.lessons.filter(l => l.classes.includes(c.id) && l.sessions.length > 1).map(l =>
          l.label + ':  ' + l.sessions.map(s => `${short(s.subject)}${s.group ? ' ' + s.group.replace('Group ', 'gr ') : ''} - ${(teacher.get(s.teacher) || {}).name || '?'}`).join(';  '));
        weekPage(doc, data, 'class', c.id, c.name, stamp, notes);
      }
      for (const t of data.teachers) weekPage(doc, data, 'teacher', t.id, t.name, `${stamp} · ${load(t.id)} periods a week`, []);
    }
    return doc.bytes();
  }

  TT.makePdf = makePdf;
  if (typeof module !== 'undefined') module.exports = TT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
