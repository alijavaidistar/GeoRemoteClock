import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildReport } from '../src/lib/report.js';
import { rangeFor, round2 } from '../src/lib/time.js';
import { applyPeople, convertSheet, decode } from './sheet.mjs';

const SOURCE = 'google-sheet';

export function loadSheet(folder = process.env.IMPORT_DIR || 'import-data') {
  const read = (name) => decode(readFileSync(join(folder, name)));
  return applyPeople(convertSheet(read('employees.csv'), read('punches.csv')), read('people.csv'));
}

export function documentsFor(sheet, now = new Date()) {
  const date = (ms) => (ms ? new Date(ms) : null);
  const docs = [];
  sheet.employees.forEach((e) => {
    docs.push(['employees', e.id, { name: e.name, email: e.email, active: e.active, jobRole: e.jobRole, createdAt: now }]);
    docs.push(['logins', e.email, { employeeId: e.id, active: e.active }]);
    if (e.access === 'admin') docs.push(['admins', e.email, { name: e.name, level: 'admin', addedBy: SOURCE, addedAt: now }]);
    docs.push(['balances', e.id, e.balances]);
    docs.push(['status', e.id, { openPunchId: sheet.openShifts.get(e.id) || null, updatedAt: now }]);
  });
  sheet.punches.forEach((p) => {
    docs.push(['punches', p.id, {
      employeeId: p.employeeId,
      clockIn: date(p.inMs),
      clockOut: date(p.outMs),
      edited: p.edited,
      note: p.note,
      closedAt: date(p.outMs)
    }]);
  });
  sheet.leave.forEach((l) => {
    docs.push(['leave', l.id, {
      employeeId: l.employeeId,
      date: l.date,
      type: l.type,
      days: l.days,
      note: l.note,
      bookedAt: now,
      bookedBy: SOURCE
    }]);
  });
  return docs;
}

export function split(items, size) {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

export async function compareWithSheet(sheet, source) {
  const wrong = [];
  const same = (label, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      wrong.push(`${label}: database ${JSON.stringify(got)}, sheet ${JSON.stringify(want)}`);
    }
  };
  const card = (p) => [p.id, p.name, p.email, p.active, p.jobRole, p.access];
  const byId = (a, b) => a.id.localeCompare(b.id);

  same('people', (await source.people()).sort(byId).map(card), sheet.employees.slice().sort(byId).map(card));
  same('punch count', await source.count('punches'), sheet.punches.length);
  same('leave count', await source.count('leave'), sheet.leave.length);
  same('login count', await source.count('logins'), sheet.employees.length);

  const periods = new Map();
  [...sheet.punches.map((p) => p.sheet.date), ...sheet.leave.map((l) => l.date)]
    .sort()
    .forEach((d) => periods.set(rangeFor(d).start, rangeFor(d)));

  let sheetHours = 0;
  let databaseHours = 0;
  let compared = 0;
  for (const range of periods.values()) {
    const [punches, leave] = await Promise.all([source.punches(range), source.leave(range)]);
    const inRange = (d) => d >= range.start && d <= range.end;
    sheet.employees.forEach((e) => {
      const label = `${e.name}, ${range.start}`;
      const mine = (x) => x.employeeId === e.id;
      const report = buildReport(punches.filter(mine), leave.filter(mine));
      const rows = sheet.punches.filter((p) => mine(p) && inRange(p.sheet.date)).sort((a, b) => a.inMs - b.inMs);
      const days = sheet.leave.filter((l) => mine(l) && inRange(l.date)).sort((a, b) => a.date.localeCompare(b.date));
      same(`${label} rows`, report.sessions.map((s) => [s.date, s.in, s.out, s.hours, s.note, s.edited]),
        rows.map((p) => [p.sheet.date, p.sheet.in, p.sheet.out, p.sheet.hours, p.note, p.edited]));
      same(`${label} leave`, report.leave.map((l) => [l.date, l.type, l.days]), days.map((l) => [l.date, l.type, l.days]));
      const want = round2(rows.reduce((n, p) => n + (p.sheet.hours || 0), 0));
      same(`${label} total`, report.total, want);
      sheetHours = round2(sheetHours + want);
      databaseHours = round2(databaseHours + report.total);
      compared++;
    });
  }

  for (const e of sheet.employees) {
    const { ptoGranted, ptoUsed, sickGranted, sickUsed } = await source.balances(e.id);
    same(`${e.name} balances`, { ptoGranted, ptoUsed, sickGranted, sickUsed }, e.balances);
    same(`${e.name} open shift`, await source.openPunchId(e.id), sheet.openShifts.get(e.id) || null);
    same(`${e.name} login`, await source.loginOwner(e.email), e.id);
  }

  return { wrong, periods: periods.size, compared, sheetHours, databaseHours };
}

export function describeSheet(sheet) {
  const list = (names) => names.join(', ') || 'none';
  return [
    `people ${sheet.employees.length} | punches ${sheet.punches.length} | leave days ${sheet.leave.length} | open shifts ${sheet.openShifts.size} | blank rows ${sheet.blankLines.length}`,
    `left out on purpose: ${sheet.leftOut.people} people, ${sheet.leftOut.punches} punches, ${sheet.leftOut.leave} leave days | placeholder emails ${sheet.placeholders}`,
    `not in the list but have punches, so imported: ${list(sheet.newPeople)}`,
    `not in the list and no punches, add them yourself: ${list(sheet.addYourself)}`,
    `rows that could not be converted: ${sheet.problems.length}`,
    ...sheet.problems.map((p) => `  row ${p.line}: ${p.text}`)
  ];
}

export function describeResult(result) {
  return [
    `pay periods ${result.periods} | person-periods compared ${result.compared} | hours: sheet ${result.sheetHours.toFixed(2)}, database ${result.databaseHours.toFixed(2)}`,
    `differences: ${result.wrong.length}`,
    ...result.wrong.slice(0, 20).map((w) => `  ${w.slice(0, 300)}`)
  ];
}

export function say(lines) {
  lines.forEach((line) => console.log(`CHECK ${line}`));
}
