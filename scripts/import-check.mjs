import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDocs, setLogLevel, Timestamp, writeBatch } from 'firebase/firestore';
import { getBalances, listLeave } from '../src/data/leave.js';
import { getOpenPunch, listPunches } from '../src/data/punches.js';
import { listPeople } from '../src/data/admin.js';
import { buildReport } from '../src/lib/report.js';
import { rangeFor, round2 } from '../src/lib/time.js';
import { applyPeople, convertSheet, decode } from './sheet.mjs';

setLogLevel('silent');
const ADMIN = 'import-check@geometris.com';
const folder = process.env.IMPORT_DIR || 'import-data';
const read = (name) => decode(readFileSync(join(folder, name)));
const sheet = applyPeople(convertSheet(read('employees.csv'), read('punches.csv')), read('people.csv'));

const env = await initializeTestEnvironment({
  projectId: 'demo-geo-import',
  firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 }
});
await env.clearFirestore();
await env.withSecurityRulesDisabled(async (ctx) => {
  const batch = writeBatch(ctx.firestore());
  batch.set(doc(ctx.firestore(), 'admins', ADMIN), { name: 'Import check' });
  await batch.commit();
});

const db = env
  .authenticatedContext('import-check', {
    email: ADMIN,
    email_verified: true,
    firebase: { sign_in_provider: 'google.com', identities: {} }
  })
  .firestore();

const stamp = (ms) => (ms ? Timestamp.fromMillis(ms) : null);
const writes = [];
sheet.employees.forEach((e) => {
  writes.push(['employees', e.id, {
    name: e.name,
    email: e.email,
    active: e.active,
    jobRole: e.jobRole,
    createdAt: Timestamp.now()
  }]);
  writes.push(['logins', e.email, { employeeId: e.id, active: e.active }]);
  if (e.access === 'admin') {
    writes.push(['admins', e.email, { name: e.name, addedBy: ADMIN, addedAt: Timestamp.now() }]);
  }
  writes.push(['balances', e.id, e.balances]);
  writes.push(['status', e.id, { openPunchId: sheet.openShifts.get(e.id) || null, updatedAt: Timestamp.now() }]);
});
sheet.punches.forEach((p) => {
  writes.push(['punches', p.id, {
    employeeId: p.employeeId,
    clockIn: stamp(p.inMs),
    clockOut: stamp(p.outMs),
    edited: p.edited,
    note: p.note,
    closedAt: stamp(p.outMs)
  }]);
});
sheet.leave.forEach((l) => {
  writes.push(['leave', l.id, {
    employeeId: l.employeeId,
    date: l.date,
    type: l.type,
    days: l.days,
    note: l.note,
    bookedAt: Timestamp.now(),
    bookedBy: 'google-sheet'
  }]);
});

const size = 200;
const parts = Array.from({ length: Math.ceil(writes.length / size) }, (_, i) => writes.slice(i * size, (i + 1) * size));
await Promise.all(
  parts.map((part) => {
    const batch = writeBatch(db);
    part.forEach(([name, id, data]) => batch.set(doc(db, name, id), data));
    return batch.commit();
  })
);

const wrong = [];
const same = (label, got, want) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${label}: database ${JSON.stringify(got)}, sheet ${JSON.stringify(want)}`);
};

const people = await listPeople(db);
const card = (p) => [p.id, p.name, p.email, p.active, p.jobRole, p.access];
const byId = (a, b) => a.id.localeCompare(b.id);
same('people', people.filter((p) => p.registered).sort(byId).map(card), sheet.employees.slice().sort(byId).map(card));
for (const [name, want] of [['punches', sheet.punches.length], ['leave', sheet.leave.length]]) {
  same(name, (await getDocs(collection(db, name))).size, want);
}

const allDates = [...sheet.punches.map((p) => p.sheet.date), ...sheet.leave.map((l) => l.date)].sort();
const periods = new Map();
allDates.forEach((d) => periods.set(rangeFor(d).start, rangeFor(d)));
let sheetHours = 0;
let databaseHours = 0;
let compared = 0;

for (const range of periods.values()) {
  const [punches, leave] = await Promise.all([listPunches(db, range), listLeave(db, range)]);
  const inRange = (d) => d >= range.start && d <= range.end;
  sheet.employees.forEach((e) => {
    const label = `${e.name}, ${range.start}`;
    const mine = (x) => x.employeeId === e.id;
    const report = buildReport(punches.filter(mine), leave.filter(mine));
    const rows = sheet.punches.filter((p) => mine(p) && inRange(p.sheet.date)).sort((a, b) => a.inMs - b.inMs);
    const days = sheet.leave.filter((l) => mine(l) && inRange(l.date)).sort((a, b) => a.date.localeCompare(b.date));
    same(`${label} rows`, report.sessions.map((s) => [s.date, s.in, s.out, s.hours, s.note]),
      rows.map((p) => [p.sheet.date, p.sheet.in, p.sheet.out, p.sheet.hours, p.note]));
    same(`${label} leave`, report.leave.map((l) => [l.date, l.type, l.days]), days.map((l) => [l.date, l.type, l.days]));
    const want = round2(rows.reduce((n, p) => n + (p.sheet.hours || 0), 0));
    same(`${label} total`, report.total, want);
    sheetHours = round2(sheetHours + want);
    databaseHours = round2(databaseHours + report.total);
    compared++;
  });
}

for (const e of sheet.employees) {
  same(`${e.name} balances`, await getBalances(db, e.id), {
    ptoGranted: e.balances.ptoGranted,
    ptoUsed: e.balances.ptoUsed,
    sickGranted: e.balances.sickGranted,
    sickUsed: e.balances.sickUsed
  });
  same(`${e.name} open shift`, (await getOpenPunch(db, e.id))?.id || null, sheet.openShifts.get(e.id) || null);
}

console.log(`CHECK people ${sheet.employees.length} | punches ${sheet.punches.length} | leave days ${sheet.leave.length} | open shifts ${sheet.openShifts.size} | blank rows ${sheet.blankLines.length}`);
console.log(`CHECK pay periods ${periods.size} | person-periods compared ${compared} | hours: sheet ${sheetHours.toFixed(2)}, database ${databaseHours.toFixed(2)}`);
console.log(`CHECK left out on purpose: ${sheet.leftOut.people} people, ${sheet.leftOut.punches} punches, ${sheet.leftOut.leave} leave days | placeholder emails ${sheet.placeholders}`);
console.log(`CHECK not in the list but have punches, so imported: ${sheet.newPeople.join(', ') || 'none'}`);
console.log(`CHECK not in the list and no punches, add them yourself: ${sheet.addYourself.join(', ') || 'none'}`);
console.log(`CHECK rows that could not be converted: ${sheet.problems.length}`);
sheet.problems.forEach((p) => console.log(`CHECK   row ${p.line}: ${p.text}`));
console.log(`CHECK differences: ${wrong.length}`);
wrong.slice(0, 20).forEach((w) => console.log(`CHECK   ${w.slice(0, 300)}`));
await env.cleanup();
process.exit(wrong.length || sheet.problems.length ? 1 : 0);
