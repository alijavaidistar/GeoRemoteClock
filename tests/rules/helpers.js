import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { addDays, isWeekend, officeDate } from '../../src/lib/time.js';

export const HOUR = 3600000;
export const AUTH_TIME = 1000;
export const AMY = 'amyId';
export const BOB = 'bobId';
export const ADMIN = 'boss@geometris.com';
export const today = officeDate(Date.now());

let env;

export const testEnv = () => env;
export const ago = (ms) => Timestamp.fromMillis(Date.now() - ms);

export function nextWeekday(from, step = 1) {
  let d = from;
  while (isWeekend(d)) d = addDays(d, step);
  return d;
}

export function weekdaysFrom(from, count) {
  const out = [];
  for (let d = from; out.length < count; d = addDays(d, 1)) if (!isWeekend(d)) out.push(d);
  return out;
}

export function as(email, token = {}) {
  return env
    .authenticatedContext(email, {
      email,
      email_verified: true,
      auth_time: AUTH_TIME,
      firebase: { sign_in_provider: 'google.com', identities: {} },
      ...token
    })
    .firestore();
}

export const amy = () => as('amy@geometris.com');
export const bob = () => as('bob@geometris.com');
export const boss = () => as(ADMIN);

export function seed(fn) {
  return env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));
}

export function unlock(id, at = Timestamp.now(), authTime = AUTH_TIME) {
  return seed((db) => setDoc(doc(db, 'unlocks', id), { at, authTime }));
}

export async function openShift(id, punchId, clockInAt) {
  await seed(async (db) => {
    await setDoc(doc(db, 'punches', punchId), {
      employeeId: id, clockIn: clockInAt, clockOut: null, edited: false, note: '', closedAt: null
    });
    await setDoc(doc(db, 'status', id), { openPunchId: punchId, updatedAt: clockInAt });
  });
}

export function useRules(name) {
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: `demo-geo-${name}${process.env.RULES_TAG || ''}`,
      firestore: {
        rules: readFileSync(process.env.RULES_FILE || 'firestore.rules', 'utf8'),
        host: '127.0.0.1',
        port: 8080
      }
    });
  });

  afterAll(() => env?.cleanup());

  beforeEach(async () => {
    await env.clearFirestore();
    await seed(async (db) => {
      const writes = [setDoc(doc(db, 'admins', ADMIN), { name: 'Boss' })];
      for (const [id, person, pin] of [[AMY, 'Amy', '1234'], [BOB, 'Bob', '5678']]) {
        const email = `${person.toLowerCase()}@geometris.com`;
        writes.push(
          setDoc(doc(db, 'employees', id), { name: person, email, active: true, createdAt: Timestamp.now() }),
          setDoc(doc(db, 'logins', email), { employeeId: id, active: true }),
          setDoc(doc(db, 'pins', id), { pin }),
          setDoc(doc(db, 'balances', id), { ptoGranted: 10, ptoUsed: 0, sickGranted: 5, sickUsed: 0 })
        );
      }
      await Promise.all(writes);
    });
  });
}
