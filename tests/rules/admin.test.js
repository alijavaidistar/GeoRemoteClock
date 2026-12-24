import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { describe, expect, test } from 'vitest';
import { addEmployee, addLeaveDay, deleteLeaveDay, deletePunch, exportAll, listChanges, listPeople, savePunch, updateEmployee } from '../../src/data/admin.js';
import { getBalances, listLeave } from '../../src/data/leave.js';
import { clockIn, getOpenPunch } from '../../src/data/punches.js';
import { loadProfile } from '../../src/data/session.js';
import { addDays } from '../../src/lib/time.js';
import { ADMIN, AMY, BOB, HOUR, MANAGER, ago, amy, as, boss, manager, openShift, today, useRules } from './helpers.js';

useRules('admin');

describe('admin', () => {
  test('staff cannot do admin work or make themselves admin', async () => {
    const db = amy();
    await assertFails(setDoc(doc(db, 'admins', 'amy@geometris.com'), { name: 'Amy' }));
    await assertFails(getDocs(collection(db, 'admins')));
    await assertFails(getDocs(collection(db, 'employees')));
    await assertFails(getDocs(collection(db, 'changeLog')));
    await assertFails(updateDoc(doc(db, 'employees', AMY), { name: 'Boss' }));
    await assertFails(setDoc(doc(db, 'logins', 'amy@geometris.com'), { employeeId: BOB, active: true }));
    await assertFails(setDoc(doc(db, 'anything', 'x'), { a: 1 }));
  });

  test('add an employee, who can then use the clock', async () => {
    const id = await addEmployee(boss(), ADMIN, {
      name: 'Cat', email: 'cat@geometris.com', jobRole: 'Sales', access: 'employee',
      balances: { ptoGranted: 10, ptoUsed: 0, sickGranted: 5, sickUsed: 0 }
    });
    const cat = as('cat@geometris.com');
    expect((await loadProfile(cat, 'cat@geometris.com')).employee).toEqual({ id, name: 'Cat', jobRole: 'Sales' });
    await assertSucceeds(clockIn(cat, id));
    await expect(addEmployee(boss(), ADMIN, { name: 'Dup', email: 'amy@geometris.com', jobRole: 'HR', access: 'employee', balances: {} }))
      .rejects.toThrow(/already uses/);
    await assertFails(addEmployee(boss(), ADMIN, { name: 'Out', email: 'out@gmail.com', jobRole: 'HR', access: 'employee', balances: {} }));
  });

  test('change an email, balances and active state', async () => {
    const before = (await listPeople(boss())).find((e) => e.id === AMY);
    await updateEmployee(boss(), ADMIN, before, {
      ...before, name: 'Amy B', email: 'amyb@geometris.com', balances: { ...before.balances, ptoGranted: 15 }
    });
    expect((await loadProfile(as('amyb@geometris.com'), 'amyb@geometris.com')).employee.id).toBe(AMY);
    expect((await loadProfile(amy(), 'amy@geometris.com')).employee).toBe(null);
    expect((await listPeople(boss())).find((e) => e.id === AMY).balances.ptoGranted).toBe(15);
  });

  test('edit and delete punches, keeping the open shift right', async () => {
    const person = { id: AMY, name: 'Amy' };
    await openShift(AMY, 'p1', ago(5 * HOUR));
    const before = { id: 'p1', inMs: Date.now() - 5 * HOUR, outMs: 0 };
    await assertFails(savePunch(boss(), ADMIN, person, before, { inMs: 2000, outMs: 1000 }));
    const closed = { id: 'p1', inMs: before.inMs, outMs: before.inMs + HOUR, note: '' };
    await savePunch(boss(), ADMIN, person, before, closed);
    expect(await getOpenPunch(boss(), AMY)).toBe(null);
    const second = await clockIn(amy(), AMY);
    await expect(savePunch(boss(), ADMIN, person, closed, { ...closed, outMs: 0 })).rejects.toThrow(/open shift/);
    await deletePunch(boss(), ADMIN, person, second);
    expect(await getOpenPunch(boss(), AMY)).toBe(null);
    await savePunch(boss(), ADMIN, person, closed, { ...closed, outMs: 0 });
    expect(await getOpenPunch(boss(), AMY)).toMatchObject({ id: 'p1', edited: true });
    expect((await listChanges(boss())).map((c) => c.action).sort())
      .toEqual(['Changed punch', 'Changed punch', 'Deleted punch']);
  });

  test('admins can add travel for a past day without changing the balance', async () => {
    const person = { id: AMY, name: 'Amy' };
    const date = addDays(today, -10);
    await addLeaveDay(boss(), ADMIN, person, { date, type: 'TRAVEL', days: 1 });
    const [day] = await listLeave(boss(), { start: date, end: date });
    await deleteLeaveDay(boss(), ADMIN, person, day);
    expect(await getBalances(boss(), AMY)).toMatchObject({ ptoUsed: 0, sickUsed: 0 });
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

  const person = async (email) => (await listPeople(boss())).find((p) => p.email === email);
  const seesEveryone = (email) => getDocs(collection(as(email), 'employees'));

  test('access can be raised to admin and lowered again', async () => {
    const before = await person('amy@geometris.com');
    expect(before.access).toBe('employee');
    await updateEmployee(boss(), ADMIN, before, { ...before, access: 'admin', jobRole: 'Manager' });
    await assertSucceeds(seesEveryone('amy@geometris.com'));
    const raised = await person('amy@geometris.com');
    expect(raised).toMatchObject({ access: 'admin', jobRole: 'Manager' });
    await updateEmployee(boss(), ADMIN, raised, { ...raised, access: 'employee' });
    await assertFails(seesEveryone('amy@geometris.com'));
  });

  test('admin access follows a changed email and ends when someone is deactivated', async () => {
    const before = await person('amy@geometris.com');
    await updateEmployee(boss(), ADMIN, before, { ...before, access: 'admin' });
    const raised = await person('amy@geometris.com');
    await updateEmployee(boss(), ADMIN, raised, { ...raised, email: 'amy2@geometris.com' });
    await assertFails(seesEveryone('amy@geometris.com'));
    await assertSucceeds(seesEveryone('amy2@geometris.com'));
    const moved = await person('amy2@geometris.com');
    await updateEmployee(boss(), ADMIN, moved, { ...moved, active: false });
    await assertFails(seesEveryone('amy2@geometris.com'));
    expect(await person('amy2@geometris.com')).toMatchObject({ access: 'employee', active: false });
  });

  test('admins cannot remove their own access, and can register themselves as staff', async () => {
    const me = await person(ADMIN);
    expect(me).toMatchObject({ registered: false, access: 'super' });
    const balances = { ptoGranted: 1, ptoUsed: 0, sickGranted: 1, sickUsed: 0 };
    await addEmployee(boss(), ADMIN, { ...me, name: 'Boss', jobRole: 'Manager', balances }, me);
    const registered = await person(ADMIN);
    expect(registered).toMatchObject({ registered: true, access: 'super', jobRole: 'Manager' });
    await assertFails(updateEmployee(boss(), ADMIN, registered, { ...registered, access: 'employee' }));
    await assertFails(deleteDoc(doc(boss(), 'admins', ADMIN)));
    await assertSucceeds(seesEveryone(ADMIN));
  });

  test('a normal admin can do the daily work', async () => {
    const balances = { ptoGranted: 1, ptoUsed: 0, sickGranted: 1, sickUsed: 0 };
    const id = await addEmployee(manager(), MANAGER, { name: 'Cat', email: 'cat@geometris.com', jobRole: 'HR', access: 'employee', balances });
    const cat = await person('cat@geometris.com');
    await updateEmployee(manager(), MANAGER, cat, { ...cat, jobRole: 'Sales', active: false });
    expect(await person('cat@geometris.com')).toMatchObject({ id, jobRole: 'Sales', active: false });
    await openShift(AMY, 'p1', ago(5 * HOUR));
    const before = { id: 'p1', inMs: Date.now() - 5 * HOUR, outMs: 0 };
    await savePunch(manager(), MANAGER, { id: AMY, name: 'Amy' }, before, { ...before, outMs: before.inMs + HOUR, note: '' });
    await addLeaveDay(manager(), MANAGER, { id: AMY, name: 'Amy' }, { date: today, type: 'PTO', days: 1 });
  });

  test('a normal admin can make someone an admin but cannot take it back', async () => {
    const before = await person('amy@geometris.com');
    await updateEmployee(manager(), MANAGER, before, { ...before, access: 'admin' });
    await assertSucceeds(seesEveryone('amy@geometris.com'));
    const raised = await person('amy@geometris.com');
    expect(raised.access).toBe('admin');
    await assertFails(updateEmployee(manager(), MANAGER, raised, { ...raised, access: 'employee' }));
    await assertFails(updateEmployee(manager(), MANAGER, raised, { ...raised, active: false }));
    await assertFails(updateEmployee(manager(), MANAGER, raised, { ...raised, email: 'gone@geometris.com' }));
    await assertFails(deleteDoc(doc(manager(), 'admins', 'amy@geometris.com')));
    await assertSucceeds(seesEveryone('amy@geometris.com'));
    await updateEmployee(boss(), ADMIN, raised, { ...raised, access: 'employee' });
    await assertFails(seesEveryone('amy@geometris.com'));
  });

  test('a normal admin can add a new person as an admin', async () => {
    const balances = { ptoGranted: 1, ptoUsed: 0, sickGranted: 1, sickUsed: 0 };
    await addEmployee(manager(), MANAGER, { name: 'Dee', email: 'dee@geometris.com', jobRole: 'HR', access: 'admin', balances });
    expect(await person('dee@geometris.com')).toMatchObject({ registered: true, access: 'admin' });
    expect((await listChanges(boss()))[0]).toMatchObject({ by: MANAGER, details: expect.stringContaining('access: admin') });
  });

  test('a normal admin can never create or become a super admin', async () => {
    const before = await person('amy@geometris.com');
    await assertFails(updateEmployee(manager(), MANAGER, before, { ...before, access: 'super' }));
    const entry = { name: 'Amy', level: 'admin', addedBy: MANAGER, addedAt: serverTimestamp() };
    await assertFails(setDoc(doc(manager(), 'admins', 'amy@geometris.com'), { ...entry, level: 'super' }));
    await assertFails(setDoc(doc(manager(), 'admins', 'amy@geometris.com'), { ...entry, addedBy: ADMIN }));
    await assertFails(setDoc(doc(manager(), 'admins', 'amy@gmail.com'), entry));
    for (const email of [ADMIN, MANAGER]) {
      await assertFails(deleteDoc(doc(manager(), 'admins', email)));
      await assertFails(setDoc(doc(manager(), 'admins', email), entry));
      await assertFails(setDoc(doc(manager(), 'admins', email), { ...entry, level: 'super' }));
      await assertFails(updateDoc(doc(manager(), 'admins', email), { level: 'super' }));
    }
  });

  test('staff cannot give admin access to anyone', async () => {
    const entry = { name: 'X', level: 'admin', addedBy: 'amy@geometris.com', addedAt: serverTimestamp() };
    await assertFails(setDoc(doc(amy(), 'admins', 'amy@geometris.com'), entry));
    await assertFails(setDoc(doc(amy(), 'admins', 'bob@geometris.com'), entry));
    await assertFails(setDoc(doc(as('stranger@geometris.com'), 'admins', 'other@geometris.com'), { ...entry, addedBy: 'stranger@geometris.com' }));
  });

  test('a normal admin cannot switch off or take over an admin through their employee record', async () => {
    const bobNow = await person('bob@geometris.com');
    await updateEmployee(boss(), ADMIN, bobNow, { ...bobNow, access: 'admin' });
    const admin = await person('bob@geometris.com');
    await assertFails(updateEmployee(manager(), MANAGER, admin, { ...admin, name: 'Changed' }));
    await assertFails(updateDoc(doc(manager(), 'employees', BOB), { active: false }));
    await assertFails(updateDoc(doc(manager(), 'employees', BOB), { email: 'other@geometris.com' }));
    await assertFails(updateDoc(doc(manager(), 'logins', 'bob@geometris.com'), { active: false }));
    await assertFails(deleteDoc(doc(manager(), 'logins', 'bob@geometris.com')));
    await assertFails(updateDoc(doc(manager(), 'employees', AMY), { email: 'Bob@Geometris.com' }));
    await assertFails(setDoc(doc(manager(), 'logins', ADMIN), { employeeId: AMY, active: true }));
  });

  test('the super admin can switch an admin off and on, and pass the role on', async () => {
    const bobNow = await person('bob@geometris.com');
    await updateEmployee(boss(), ADMIN, bobNow, { ...bobNow, access: 'admin' });
    await assertSucceeds(seesEveryone('bob@geometris.com'));
    const on = await person('bob@geometris.com');
    await updateEmployee(boss(), ADMIN, on, { ...on, active: false });
    await assertFails(seesEveryone('bob@geometris.com'));
    const off = await person('bob@geometris.com');
    await updateEmployee(boss(), ADMIN, off, { ...off, active: true, access: 'super' });
    expect(await loadProfile(as('bob@geometris.com'), 'bob@geometris.com')).toMatchObject({ isAdmin: true, isSuper: true });
    const promoted = await person('bob@geometris.com');
    await updateEmployee(boss(), ADMIN, promoted, { ...promoted, access: 'admin' });
    expect(await loadProfile(as('bob@geometris.com'), 'bob@geometris.com')).toMatchObject({ isAdmin: true, isSuper: false });
    await assertFails(updateDoc(doc(boss(), 'admins', ADMIN), { level: 'admin' }));
    await assertFails(setDoc(doc(boss(), 'admins', 'amy@geometris.com'), { name: 'Amy', level: 'king' }));
  });

  test('an admin saved without a level is a normal admin', async () => {
    expect(await loadProfile(manager(), MANAGER)).toMatchObject({ isAdmin: true, isSuper: false });
    expect(await person(MANAGER)).toMatchObject({ access: 'admin', registered: false });
  });

  test('job role must be short text, and staff cannot change their own', async () => {
    await assertFails(updateDoc(doc(boss(), 'employees', AMY), { jobRole: 5 }));
    await assertFails(updateDoc(doc(boss(), 'employees', AMY), { jobRole: 'x'.repeat(41) }));
    await assertFails(updateDoc(doc(amy(), 'employees', AMY), { jobRole: 'Manager' }));
    await assertFails(setDoc(doc(boss(), 'admins', 'x@gmail.com'), { name: 'X' }));
  });

  test('the change log cannot be edited or signed as someone else', async () => {
    await addLeaveDay(boss(), ADMIN, { id: AMY, name: 'Amy' }, { date: today, type: 'PTO', days: 1 });
    const [entry] = await listChanges(boss());
    expect(entry).toMatchObject({ by: ADMIN, action: 'Added time off', employeeName: 'Amy' });
    await assertFails(deleteDoc(doc(boss(), 'changeLog', entry.id)));
    await assertFails(updateDoc(doc(boss(), 'changeLog', entry.id), { by: 'x' }));
    await assertFails(setDoc(doc(boss(), 'changeLog', 'z'), {
      at: serverTimestamp(), by: 'amy@geometris.com', action: 'x', employeeId: '', employeeName: '', details: ''
    }));
  });

  test('only admins can download the backup', async () => {
    const backup = await exportAll(boss());
    expect(Object.keys(backup.employees)).toHaveLength(2);
    await assertFails(exportAll(amy()));
  });
});
