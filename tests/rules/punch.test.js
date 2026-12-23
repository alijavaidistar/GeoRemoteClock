import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { beforeEach, describe, expect, test } from 'vitest';
import { getBalances } from '../../src/data/leave.js';
import { clockIn, clockOut, closeForgotten, getOpenPunch, listPunches } from '../../src/data/punches.js';
import { AMY, BOB, HOUR, ago, amy, as, bob, openShift, today, unlock, useRules } from './helpers.js';

useRules('punch');

describe('punching', () => {
  beforeEach(() => unlock(AMY));

  test('clock in, then out', async () => {
    const opened = await clockIn(amy(), AMY);
    expect(Math.abs(opened.inMs - Date.now())).toBeLessThan(10000);
    expect((await getOpenPunch(amy(), AMY)).id).toBe(opened.id);
    const closed = await clockOut(amy(), AMY, opened.id);
    expect(closed.outMs).toBeGreaterThan(closed.inMs);
    expect(closed.edited).toBe(false);
    expect(await getOpenPunch(amy(), AMY)).toBe(null);
    await assertSucceeds(clockIn(amy(), AMY));
  });

  test('a second open shift is refused', async () => {
    await clockIn(amy(), AMY);
    await assertFails(clockIn(amy(), AMY));
    const ref = doc(collection(amy(), 'punches'));
    await assertFails(setDoc(ref, {
      employeeId: AMY, clockIn: serverTimestamp(), clockOut: null, edited: false, note: '', closedAt: null
    }));
  });

  test('the open-shift record cannot be cleared on its own', async () => {
    await clockIn(amy(), AMY);
    const status = doc(amy(), 'status', AMY);
    await assertFails(setDoc(status, { openPunchId: null, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(status, { openPunchId: 'other', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(status));
  });

  test('fake clock-in times are refused', async () => {
    const db = amy();
    const ref = doc(collection(db, 'punches'));
    const batch = writeBatch(db);
    batch.set(ref, { employeeId: AMY, clockIn: ago(3 * HOUR), clockOut: null, edited: false, note: '', closedAt: null });
    batch.set(doc(db, 'status', AMY), { openPunchId: ref.id, updatedAt: serverTimestamp() });
    await assertFails(batch.commit());
  });

  function close(db, fields) {
    const batch = writeBatch(db);
    batch.update(doc(db, 'punches', 'p1'), { closedAt: serverTimestamp(), ...fields });
    batch.set(doc(db, 'status', AMY), { openPunchId: null, updatedAt: serverTimestamp() });
    return batch.commit();
  }

  test('a typed clock-out must be marked as edited', async () => {
    await openShift(AMY, 'p1', ago(10 * HOUR));
    await assertFails(close(amy(), { clockOut: ago(HOUR) }));
    await assertFails(close(amy(), { clockOut: ago(HOUR), edited: true, note: 'all normal' }));
    await assertSucceeds(close(amy(), { clockOut: ago(HOUR), edited: true, note: 'Edited - forgot clock out' }));
  });

  test('a typed clock-out must be after clock-in, not in the future and within 24 hours', async () => {
    const note = 'Edited - forgot clock out';
    await openShift(AMY, 'p1', ago(30 * HOUR));
    await assertFails(close(amy(), { clockOut: ago(31 * HOUR), edited: true, note }));
    await assertFails(close(amy(), { clockOut: ago(5 * HOUR), edited: true, note }));
    await assertFails(close(amy(), { clockOut: ago(-HOUR), edited: true, note }));
    await assertFails(close(amy(), { clockOut: ago(20 * HOUR), clockIn: ago(40 * HOUR), edited: true, note }));
    await assertSucceeds(close(amy(), { clockOut: ago(20 * HOUR), edited: true, note }));
  });

  test('a recent shift cannot be closed in the future or without the edited mark', async () => {
    const note = 'Edited - forgot clock out';
    await openShift(AMY, 'p1', ago(5 * HOUR));
    await assertFails(close(amy(), { clockOut: ago(-HOUR), edited: true, note }));
    await assertFails(close(amy(), { clockOut: ago(HOUR), edited: false, note }));
    await assertSucceeds(close(amy(), { clockOut: ago(HOUR), edited: true, note }));
  });

  test('a normal clock-out is refused after 16 hours', async () => {
    await openShift(AMY, 'p1', ago(17 * HOUR));
    await assertFails(clockOut(amy(), AMY, 'p1'));
  });

  test('an overnight shift closes normally', async () => {
    await openShift(AMY, 'p1', ago(9 * HOUR));
    const closed = await clockOut(amy(), AMY, 'p1');
    expect(closed.edited).toBe(false);
  });

  test('a forgotten shift is fixed and a new one starts', async () => {
    await openShift(AMY, 'p1', ago(24 * HOUR));
    const out = Date.now() - 16 * HOUR;
    const { fixed, opened } = await closeForgotten(amy(), AMY, 'p1', out, 'Edited - forgot clock out (test)');
    expect(fixed).toMatchObject({ edited: true, outMs: out });
    expect((await getOpenPunch(amy(), AMY)).id).toBe(opened.id);
  });

  test('finished punches cannot be changed or deleted by staff', async () => {
    const { id } = await clockIn(amy(), AMY);
    await clockOut(amy(), AMY, id);
    const ref = doc(amy(), 'punches', id);
    await assertFails(updateDoc(ref, { clockOut: serverTimestamp(), closedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { note: 'hi' }));
    await assertFails(deleteDoc(ref));
  });

  test('staff see only their own punches', async () => {
    await unlock(BOB);
    const { id } = await clockIn(bob(), BOB);
    await assertFails(getDoc(doc(amy(), 'punches', id)));
    await assertFails(getDocs(collection(amy(), 'punches')));
    await assertFails(getDocs(query(collection(amy(), 'punches'), where('employeeId', '==', BOB))));
    await assertFails(clockOut(amy(), BOB, id));
    await assertFails(getDoc(doc(amy(), 'employees', BOB)));
    await assertFails(getBalances(amy(), BOB));
    expect(await listPunches(amy(), { employeeId: AMY, start: today, end: today })).toEqual([]);
  });
});
