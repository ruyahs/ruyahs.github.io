# School Timetable Builder (South Africa, Grades 8-12)

Open `index.html` in a browser (from disk or from GitHub Pages). No server, install or internet connection is needed.

1. **Timetables**: press *Generate timetable*, then view any class or teacher.
2. **School day / Subjects / Teachers / Classes & lessons**: change the sample school into yours.
3. **Export & import**: download a ZIP (PDF + `timetable.json`), or open one that someone sent you.

## The default school

| | |
|---|---|
| Classes | Grades 8-12, A to G (35 classes) |
| Week | 5 days of 8 periods, 07:45 to 14:30, registration and two breaks |
| Grades 8-9 (Senior Phase) | Home Language 5 h, First Additional Language 4 h, Mathematics 4.5 h, Natural Sciences 3 h, Social Sciences 3 h, Technology 2 h, EMS 2 h, Life Orientation 2 h, Creative Arts 2 h |
| Grades 10-12 (FET) | Home Language 4.5 h, First Additional Language 4.5 h, Maths or Maths Literacy 4.5 h, Life Orientation 2 h, three electives of 4 h |
| Languages | English HL and Afrikaans FAL (rename under *Subjects*) |
| Teacher load | at most 35 of 40 periods (PAM: 85-90% for secondary post level 1) |

Hours are turned into whole periods, so a few subjects get slightly more or less than their exact hours.

The elective blocks, class groupings, bell times and teacher names are **examples, not policy**. Schools choose
their own subject packages. Check the current CAPS documents, the NPPPR (subject combinations) and PAM
(workload) from the Department of Basic Education before relying on a timetable.

## How lessons work

A *lesson* happens at one time. It has one or more classes and one or more groups (subject + teacher):

* one class, one group: an ordinary lesson;
* several classes, one group: classes sharing a teacher in the same period;
* several classes, several groups: subject choice, e.g. Grade 10 splitting into Accounting, History and so on.

The generator never double-books a class or teacher, honours "unavailable" periods, and tries to spread each
subject across the week. Rooms are not scheduled.

## Command line

    node cli.js --out bundle.zip              # sample school
    node cli.js --in mine.zip --out school --git   # write files and commit them

## Tests

    node --test                     # everything, from this folder (Node 20 or newer)

* `tests/data.test.js`: the sample school, curriculum maths, staffing and generator.
* `tests/export.test.js`: JSON, ZIP, PDF and the command line (needs `git`).
* `tests/ui.test.js`: the app in Chromium, with screenshot comparisons against `tests/screenshots/`.
  It is skipped without Playwright (`npm i -g playwright`, then set `NODE_PATH` to `npm root -g`).

Screenshots depend on the fonts of the computer that made them. On another machine, or after an
intended design change, remake them and look at the images before committing:

    UPDATE_SNAPSHOTS=1 node --test tests/ui.test.js

## Files

`js/model.js` data, curriculum and checks · `js/scheduler.js` generator · `js/pdf.js` PDF ·
`js/bundle.js` JSON and ZIP · `js/app.js` interface · `cli.js` command line.
