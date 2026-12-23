import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { describe, expect, test } from 'vitest';
import { getBalances } from '../../src/data/leave.js';
import { getPinState, getUnlock, lockNow, submitPin } from '../../src/data/pin.js';
import { clockIn, listPunches } from '../../src/data/punches.js';
import { AMY, AUTH_TIME, BOB, HOUR, ago, amy, bob, boss, seed, today, unlock, useRules } from './helpers.js';

useRules('pin');

describe('PIN', () => {
  test('the right PIN unlocks and clears the count', async () => {
    expect(await submitPin(amy(), AMY, '0000', AUTH_TIME)).toMatchObject({ ok: false, left: 4 });
    expect(await submitPin(amy(), AMY, '1234', AUTH_TIME)).toMatchObject({ ok: true });
    expect(await getUnlock(amy(), AMY, AUTH_TIME)).toBeGreaterThan(Date.now());
    expect((await getPinState(amy(), AMY)).used).toBe(0);
    await assertSucceeds(clockIn(amy(), AMY));
  });

  test('five wrong tries lock it, even for the right PIN', async () => {
    for (let left = 4; left >= 0; left--) {
      expect(await submitPin(amy(), AMY, '0000', AUTH_TIME)).toMatchObject({ ok: false, left });
    }
    const locked = await submitPin(amy(), AMY, '1234', AUTH_TIME);
    expect(locked.ok).toBe(false);
    expect(locked.lockedUntil).toBeGreaterThan(Date.now() + 58 * 60000);
    expect(await getUnlock(amy(), AMY, AUTH_TIME)).toBe(0);
  });

  test('tries open up again after an hour', async () => {
    await seed((db) => setDoc(doc(db, 'pinAttempts', AMY), { count: 5, windowStart: ago(61 * 60000), lastAt: ago(61 * 60000) }));
    expect(await submitPin(amy(), AMY, '1234', AUTH_TIME)).toMatchObject({ ok: true });
  });

  test('the count cannot be reset, skipped, rewound or avoided', async () => {
    await submitPin(amy(), AMY, '0000', AUTH_TIME);
    await submitPin(amy(), AMY, '0001', AUTH_TIME);
    const db = amy();
    const attempts = doc(db, 'pinAttempts', AMY);
    const now = serverTimestamp;
    await assertFails(deleteDoc(attempts));
    await assertFails(setDoc(attempts, { count: 0, windowStart: now(), lastAt: now() }));
    await assertFails(setDoc(attempts, { count: 1, windowStart: now(), lastAt: now() }));
    await assertFails(updateDoc(attempts, { count: 2, lastAt: now() }));
    await assertFails(updateDoc(attempts, { count: 3, lastAt: now(), windowStart: ago(2 * HOUR) }));
    await assertFails(setDoc(doc(db, 'pinGuesses', AMY), { guess: '1234', at: now() }));
  });

  test('a sixth guess is refused by the database itself', async () => {
    await seed((db) => setDoc(doc(db, 'pinAttempts', AMY), { count: 5, windowStart: ago(60000), lastAt: ago(60000) }));
    const db = amy();
    const batch = writeBatch(db);
    batch.update(doc(db, 'pinAttempts', AMY), { count: 6, lastAt: serverTimestamp() });
    batch.set(doc(db, 'pinGuesses', AMY), { guess: '1234', at: serverTimestamp() });
    await assertFails(batch.commit());
  });

  test('an unlock cannot be forged', async () => {
    const db = amy();
    const forged = { at: serverTimestamp(), authTime: AUTH_TIME };
    await assertFails(setDoc(doc(db, 'unlocks', AMY), forged));
    const batch = writeBatch(db);
    batch.set(doc(db, 'unlocks', AMY), forged);
    batch.set(doc(db, 'pinAttempts', AMY), { count: 0, windowStart: serverTimestamp(), lastAt: serverTimestamp() });
    batch.delete(doc(db, 'pinGuesses', AMY));
    await assertFails(batch.commit());
  });

  test('nobody can read PINs or guesses, not even admins', async () => {
    await submitPin(amy(), AMY, '0000', AUTH_TIME);
    for (const db of [amy(), bob(), boss()]) {
      await assertFails(getDoc(doc(db, 'pins', AMY)));
      await assertFails(getDoc(doc(db, 'pinGuesses', AMY)));
      await assertFails(getDocs(collection(db, 'pins')));
    }
    await assertFails(setDoc(doc(amy(), 'pins', AMY), { pin: '9999' }));
  });

  test('without a PIN, an old unlock or another login, nothing opens', async () => {
    const range = { employeeId: AMY, start: today, end: today };
    await assertFails(clockIn(amy(), AMY));
    await assertFails(listPunches(amy(), range));
    await assertFails(getBalances(amy(), AMY));
    await unlock(AMY, ago(31 * 60000));
    await assertFails(listPunches(amy(), range));
    await unlock(AMY, Timestamp.now(), 999);
    await assertFails(listPunches(amy(), range));
    await unlock(AMY);
    await assertSucceeds(listPunches(amy(), range));
    await lockNow(amy(), AMY);
    await assertFails(listPunches(amy(), range));
  });

  test('one employee cannot use or unlock another', async () => {
    await unlock(BOB);
    await assertFails(submitPin(amy(), BOB, '5678', AUTH_TIME));
    await assertFails(clockIn(amy(), BOB));
  });
});
