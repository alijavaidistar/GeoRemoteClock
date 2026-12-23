import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { describe, expect, test } from 'vitest';
import { clockIn, listPunches } from '../../src/data/punches.js';
import { loadProfile, watchProfile } from '../../src/data/session.js';
import { ADMIN, AMY, amy, as, boss, seed, testEnv, today, useRules } from './helpers.js';

useRules('access');

describe('who gets in', () => {
  const secrets = ['employees', 'punches', 'leave', 'balances', 'status', 'logins', 'admins', 'changeLog'];

  test('nobody signed out can read or write anything', async () => {
    const db = testEnv().unauthenticatedContext().firestore();
    for (const name of secrets) {
      await assertFails(getDocs(collection(db, name)));
      await assertFails(setDoc(doc(db, name, 'x'), { a: 1 }));
    }
  });

  test('outside, look-alike, unverified and password accounts are refused', async () => {
    await seed(async (db) => {
      for (const email of ['amy@gmail.com', 'amy@geometris.com.evil.com', 'amy@evilgeometris.com', 'amy@geometrisxcom']) {
        await setDoc(doc(db, 'admins', email), { name: 'x' });
      }
    });
    const intruders = [
      as('amy@gmail.com'),
      as('amy@geometris.com.evil.com'),
      as('amy@evilgeometris.com'),
      as('amy@geometrisxcom'),
      as(ADMIN, { email_verified: false }),
      as(ADMIN, { firebase: { sign_in_provider: 'password', identities: {} } })
    ];
    for (const db of intruders) {
      await assertFails(getDocs(collection(db, 'employees')));
      await assertFails(getDoc(doc(db, 'employees', AMY)));
    }
  });

  test('a company account that is not on the list sees nothing', async () => {
    const db = as('stranger@geometris.com');
    expect(await loadProfile(db, 'stranger@geometris.com')).toMatchObject({ isAdmin: false, employee: null });
    await assertFails(getDoc(doc(db, 'employees', AMY)));
    await assertFails(getDocs(collection(db, 'punches')));
  });

  test('profiles load for staff and admins', async () => {
    expect(await loadProfile(amy(), 'Amy@geometris.com')).toMatchObject({ isAdmin: false, employee: { id: AMY, name: 'Amy' } });
    expect(await loadProfile(boss(), ADMIN)).toMatchObject({ isAdmin: true, employee: null });
  });

  test('access opens and closes live, without signing in again', async () => {
    const email = 'new@geometris.com';
    const seen = [];
    const stop = watchProfile(as(email), email, (p) => seen.push(p.employee?.name || null), () => seen.push('error'));
    const until = (n) => expect.poll(() => seen.length, { timeout: 8000 }).toBe(n);
    await until(1);
    await seed((db) => setDoc(doc(db, 'employees', 'newId'), { name: 'New', email, active: true }));
    await seed((db) => setDoc(doc(db, 'logins', email), { employeeId: 'newId', active: true }));
    await until(2);
    await seed((db) => updateDoc(doc(db, 'logins', email), { active: false }));
    await until(3);
    stop();
    expect(seen).toEqual([null, 'New', null]);
  });

  test('a deactivated employee is locked out at once', async () => {
    await assertSucceeds(clockIn(amy(), AMY));
    await seed((db) => updateDoc(doc(db, 'logins', 'amy@geometris.com'), { active: false }));
    await assertFails(listPunches(amy(), { employeeId: AMY, start: today, end: today }));
    await assertFails(getDoc(doc(amy(), 'employees', AMY)));
  });
});
