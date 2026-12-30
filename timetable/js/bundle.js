/* JSON export, ZIP writing/reading and the shareable bundle. */
(function (root) {
  'use strict';
  const TT = root.TT || (root.TT = {});

  /* One record per line, fixed key order: small, readable differences in Git. */
  function toJSON(data) {
    const periods = TT.lessonPeriods(data);
    const out = Object.assign({}, data, {
      bellTimes: TT.bellTimes(data.day).rows,
      lessons: data.lessons.map(l => Object.assign({}, l, { periodsPerWeek: periods[l.id] })),
    });
    const rows = a => a.length ? '[\n' + a.map(x => '    ' + JSON.stringify(x)).join(',\n') + '\n  ]' : '[]';
    return '{\n' + Object.keys(out).map(k => {
      const v = out[k];
      let s;
      if (Array.isArray(v)) s = rows(v);
      else if (k === 'timetable' && v) s = '{\n  "seed": ' + JSON.stringify(v.seed) + ',\n  "placements": ' + rows(v.placements) + '\n  }';
      else s = JSON.stringify(v);
      return '  ' + JSON.stringify(k) + ': ' + s;
    }).join(',\n') + '\n}\n';
  }

  function fromJSON(text) {
    const data = JSON.parse(text);
    if (!data || data.format !== TT.FORMAT) throw new Error('This is not a school timetable data file.');
    if (data.formatVersion !== 1) throw new Error('This file was made by a newer version of the app.');
    delete data.bellTimes;
    (data.lessons || []).forEach(l => delete l.periodsPerWeek);
    return data;
  }

  const CRC = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const enc = new TextEncoder();

  function zip(files, date) {
    date = date || new Date();
    const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
    const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const parts = [], central = [];
    let offset = 0;
    const record = (size, fields) => {
      const b = new Uint8Array(size), v = new DataView(b.buffer);
      for (const [at, value, bytes] of fields) bytes === 4 ? v.setUint32(at, value, true) : v.setUint16(at, value, true);
      return b;
    };
    for (const f of files) {
      const name = enc.encode(f.name), body = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(body);
      const local = record(30, [[0, 0x04034b50, 4], [4, 20], [6, 0x800], [10, time], [12, day], [14, crc, 4], [18, body.length, 4], [22, body.length, 4], [26, name.length]]);
      const dir = record(46, [[0, 0x02014b50, 4], [4, 20], [6, 20], [8, 0x800], [12, time], [14, day], [16, crc, 4], [20, body.length, 4], [24, body.length, 4], [28, name.length], [42, offset, 4]]);
      parts.push(local, name, body);
      central.push(dir, name);
      offset += 30 + name.length + body.length;
    }
    const size = central.reduce((a, b) => a + b.length, 0);
    const end = record(22, [[0, 0x06054b50, 4], [8, files.length], [10, files.length], [12, size, 4], [16, offset, 4]]);
    const all = [...parts, ...central, end];
    const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let at = 0;
    for (const p of all) { out.set(p, at); at += p.length; }
    return out;
  }

  /* Read one file out of a ZIP (stored, or deflated if someone re-zipped the bundle). */
  async function unzipText(bytes, wanted) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('This ZIP file is damaged.');
    let at = v.getUint32(end + 16, true);
    for (let i = 0, n = v.getUint16(end + 10, true); i < n; i++) {
      const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
      if (name === wanted || name.endsWith('/' + wanted)) {
        const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
        let body = bytes.subarray(start, start + size);
        if (method === 8) body = new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
        else if (method !== 0) throw new Error('This ZIP uses a compression method the app cannot read.');
        return new TextDecoder().decode(body);
      }
      at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    throw new Error('There is no ' + wanted + ' inside this ZIP file.');
  }

  function bundleFiles(data) {
    const readme = `${data.school.name}: school timetable ${data.school.year}, revision ${data.revision}

timetable.pdf   Printable timetable: school day, classes, teachers, subjects,
                one page per class and one page per teacher.
timetable.json  The same information as data. Open it (or this whole ZIP) in the
                timetable app with "Export & import" > "Open a file" to view or change it.

Keeping a history with Git
  Unzip into a folder, then:  git init && git add . && git commit -m "Revision ${data.revision}"
  For each later revision, unzip over the same folder and commit again.
  "git diff" shows changed lessons line by line.
`;
    return [
      { name: 'timetable.json', data: toJSON(data) },
      { name: 'timetable.pdf', data: TT.makePdf(data) },
      { name: 'README.txt', data: readme }
    ];
  }

  Object.assign(TT, { toJSON, fromJSON, zip, unzipText, bundleFiles });
  if (typeof module !== 'undefined') module.exports = TT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
