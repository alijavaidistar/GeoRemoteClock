import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { describe, expect, test } from 'vitest';
import { addAdmin, addEmployee, addLeaveDay, deleteLeaveDay, deletePunch, exportAll, listChanges, listEmployees, removeAdmin, resetPin, savePunch, updateEmployee } from '../../src/data/admin.js';
import { getBalances, listLeave } from '../../src/data/leave.js';
import { submitPin } from '../../src/data/pin.js';
import { clockIn, getOpenPunch } from '../../src/data/punches.js';
import { loadProfile } from '../../src/data/session.js';
import { addDays } from '../../src/lib/time.js';
import { ADMIN, AMY, AUTH_TIME, BOB, HOUR, ago, amy, as, boss, openShift, today, unlock, useRules } from './helpers.js';

useRules('admin');

describe('admin', () => {
  test('staff cannot do admin work or make themselves admin', async () => {
    await unlock(AMY);
    const db = amy();
    await assertFails(setDoc(doc(db, 'admins', 'amy@geometris.com'), { name: 'Amy' }));
    await assertFails(getDocs(collection(db, 'admins')));
    await assertFails(getDocs(collection(db, 'employees')));
    await assertFails(getDocs(collection(db, 'changeLog')));
    await assertFails(updateDoc(doc(db, 'employees', AMY), { name: 'Boss' }));
    await assertFails(setDoc(doc(db, 'logins', 'amy@geometris.com'), { employeeId: BOB, active: true }));
    await assertFails(setDoc(doc(db, 'anything', 'x'), { a: 1 }));
  });

  test('add an employee, who can then sign in with the PIN', async () => {
    const { id, pin } = await addEmployee(boss(), ADMIN, {
      name: 'Cat', email: 'cat@geometris.com',
      balances: { ptoGranted: 10, ptoUsed: 0, sickGranted: 5, sickUsed: 0 }
    });
    expect(pin).toMatch(/^\d{4}$/);
    const cat = as('cat@geometris.com');
    expect((await loadProfile(cat, 'cat@geometris.com')).employee).toEqual({ id, name: 'Cat' });
    expect((await submitPin(cat, id, pin, AUTH_TIME)).ok).toBe(true);
    await expect(addEmployee(boss(), ADMIN, { name: 'Dup', email: 'amy@geometris.com', balances: {} }))
      .rejects.toThrow(/already uses/);
    await assertFails(addEmployee(boss(), ADMIN, { name: 'Out', email: 'out@gmail.com', balances: {} }));
  });

  test('change an email, balances and active state', async () => {
    const before = (await listEmployees(boss())).find((e) => e.id === AMY);
    await updateEmployee(boss(), ADMIN, before, {
      name: 'Amy B', email: 'amyb@geometris.com', active: true, balances: { ...before.balances, ptoGranted: 15 }
    });
    expect((await loadProfile(as('amyb@geometris.com'), 'amyb@geometris.com')).employee.id).toBe(AMY);
    expect((await loadProfile(amy(), 'amy@geometris.com')).employee).toBe(null);
    expect((await listEmployees(boss())).find((e) => e.id === AMY).balances.ptoGranted).toBe(15);
  });

  test('a PIN reset ends the old PIN and the current unlock', async () => {
    await unlock(AMY);
    const pin = await resetPin(boss(), ADMIN, { id: AMY, name: 'Amy' });
    await assertFails(getBalances(amy(), AMY));
    if (pin !== '1234') expect((await submitPin(amy(), AMY, '1234', AUTH_TIME)).ok).toBe(false);
    expect((await submitPin(amy(), AMY, pin, AUTH_TIME)).ok).toBe(true);
  });

  test('edit, add and delete punches, keeping the open shift right', async () => {
    const person = { id: AMY, name: 'Amy' };
    await openShift(AMY, 'p1', ago(5 * HOUR));
    const before = { id: 'p1', inMs: Date.now() - 5 * HOUR, outMs: 0 };
    await assertFails(savePunch(boss(), ADMIN, person, before, { inMs: 2000, outMs: 1000 }));
    await expect(savePunch(boss(), ADMIN, person, null, { inMs: 1000, outMs: 0 })).rejects.toThrow(/open shift/);
    await savePunch(boss(), ADMIN, person, before, { inMs: before.inMs, outMs: before.inMs + HOUR, note: '' });
    expect(await getOpenPunch(boss(), AMY)).toBe(null);
    await savePunch(boss(), ADMIN, person, null, { inMs: Date.now() - HOUR, outMs: 0, note: '' });
    const open = await getOpenPunch(boss(), AMY);
    expect(open.edited).toBe(true);
    await deletePunch(boss(), ADMIN, person, open);
    expect(await getOpenPunch(boss(), AMY)).toBe(null);
    await unlock(AMY);
    await assertSucceeds(clockIn(amy(), AMY));
    expect((await listChanges(boss())).map((c) => c.action).sort())
      .toEqual(['Added punch', 'Changed punch', 'Deleted punch']);
  });

  test('add and remove time off, including a half day in the past', async () => {
    const person = { id: AMY, name: 'Amy' };
    const date = addDays(today, -40);
    await addLeaveDay(boss(), ADMIN, person, { date, type: 'SICK', days: 0.5 });
    expect((await getBalances(boss(), AMY)).sickUsed).toBe(0.5);
    await expect(addLeaveDay(boss(), ADMIN, person, { date, type: 'PTO', days: 1 })).rejects.toThrow(/already booked/);
    const [leave] = await listLeave(boss(), { start: date, end: date });
    await deleteLeaveDay(boss(), ADMIN, person, leave);
    expect((await getBalances(boss(), AMY)).sickUsed).toBe(0);
  });

  test('admins can add and remove other admins but not themselves', async () => {
    await addAdmin(boss(), ADMIN, 'amy@geometris.com', 'Amy');
    await assertSucceeds(getDocs(collection(amy(), 'employees')));
    await removeAdmin(boss(), ADMIN, 'amy@geometris.com');
    await assertFails(getDocs(collection(amy(), 'employees')));
    await assertFails(removeAdmin(boss(), ADMIN, ADMIN));
    await assertFails(addAdmin(boss(), ADMIN, 'x@gmail.com', 'X'));
  });

  test('the change log cannot be edited or signed as someone else', async () => {
    await resetPin(boss(), ADMIN, { id: AMY, name: 'Amy' });
    const [entry] = await listChanges(boss());
    expect(entry).toMatchObject({ by: ADMIN, action: 'Reset PIN', employeeName: 'Amy' });
    expect(JSON.stringify(entry)).not.toMatch(/"pin"/);
    await assertFails(deleteDoc(doc(boss(), 'changeLog', entry.id)));
    await assertFails(updateDoc(doc(boss(), 'changeLog', entry.id), { by: 'x' }));
    await assertFails(setDoc(doc(boss(), 'changeLog', 'z'), {
      at: serverTimestamp(), by: 'amy@geometris.com', action: 'x', employeeId: '', employeeName: '', details: ''
    }));
  });

  test('the backup includes data but no PINs', async () => {
    const backup = await exportAll(boss());
    expect(Object.keys(backup.employees)).toHaveLength(2);
    expect(JSON.stringify(backup)).not.toContain('"pin"');
    await assertFails(exportAll(amy()));
  });
});
