import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { addDays, isWeekend, officeDate, rangeFor, wallToMs } from '../src/lib/time.js';

const HOUR = 3600000;
const now = Date.now();
const today = officeDate(now);

const env = await initializeTestEnvironment({
  projectId: 'demo-geo-remote-clock',
  firestore: { host: '127.0.0.1', port: 8080 }
});

const people = [
  { id: 'demoAmy', name: 'Amy Demo', jobRole: 'Engineer' },
  { id: 'demoBob', name: 'Bob Demo', jobRole: 'Sales' },
  { id: 'demoCat', name: 'Cat Demo', jobRole: 'Support' }
];

function at(ymd, hour, minute = 0) {
  const [y, m, d] = ymd.split('-').map(Number);
  return wallToMs(y, m - 1, d, hour, minute, 'America/Chicago');
}

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  const put = (path, data) => setDoc(doc(db, path), data);
  const punch = (id, employeeId, inMs, outMs, extra = {}) =>
    put(`punches/${id}`, {
      employeeId,
      clockIn: Timestamp.fromMillis(inMs),
      clockOut: outMs ? Timestamp.fromMillis(outMs) : null,
      edited: false,
      note: '',
      closedAt: outMs ? Timestamp.fromMillis(outMs) : null,
      ...extra
    });

  await put('admins/boss@geometris.com', { name: 'Boss Demo', level: 'super' });
  await put('admins/manager@geometris.com', { name: 'Manager Demo', level: 'admin' });
  for (const p of people) {
    const email = `${p.name.split(' ')[0].toLowerCase()}@geometris.com`;
    await put(`employees/${p.id}`, { name: p.name, email, active: true, jobRole: p.jobRole, createdAt: Timestamp.now() });
    await put(`logins/${email}`, { employeeId: p.id, active: true });
    await put(`balances/${p.id}`, { ptoGranted: 10, ptoUsed: 0, sickGranted: 5, sickUsed: 0 });
  }

  const start = rangeFor(today, 'period', -1).start;
  for (let d = start, n = 0; d < today; d = addDays(d, 1), n++) {
    if (isWeekend(d)) continue;
    await punch(`amy${n}a`, 'demoAmy', at(d, 9, n), at(d, 12, 25));
    await punch(`amy${n}b`, 'demoAmy', at(d, 13), at(d, 17, 30));
    if (n % 3 === 0) await punch(`amy${n}c`, 'demoAmy', at(d, 22), at(d, 23, 15));
    await punch(`bob${n}`, 'demoBob', at(d, 8), at(d, 16, n), n === 2
      ? { edited: true, note: 'Edited - forgot clock out (entered by employee, demo)' }
      : {});
  }

  await punch('bobOpen', 'demoBob', now - 26 * HOUR, 0);
  await put('status/demoBob', { openPunchId: 'bobOpen', updatedAt: Timestamp.now() });
  await punch('catOpen', 'demoCat', now - 14 * HOUR, 0);
  await put('status/demoCat', { openPunchId: 'catOpen', updatedAt: Timestamp.now() });
});

await env.cleanup();
console.log('Demo data ready. Staff: amy, bob, cat. Admin: manager. Super admin: boss. Anyone else has no access yet.');
