import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp,
  Timestamp, writeBatch
} from 'firebase/firestore';
import { COMPANY_DOMAIN } from '../config.js';
import { officeDate, officeTime, round2 } from '../lib/time.js';
import { leaveIdOf, usedField } from './leave.js';

const BALANCE_FIELDS = ['ptoGranted', 'ptoUsed', 'sickGranted', 'sickUsed'];

export function randomPin() {
  const value = new Uint32Array(1);
  do crypto.getRandomValues(value);
  while (value[0] >= 4294960000);
  return String(value[0] % 10000).padStart(4, '0');
}

export function cleanEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function isCompanyEmail(email) {
  return new RegExp(`^[a-z0-9._%+-]+@${COMPANY_DOMAIN.replace('.', '[.]')}$`).test(email);
}

export function whenText(ms) {
  return ms ? `${officeDate(ms)} ${officeTime(ms)}` : 'still in';
}

function log(writer, db, admin, action, employee, details) {
  writer.set(doc(collection(db, 'changeLog')), {
    at: serverTimestamp(),
    by: admin,
    action,
    employeeId: employee?.id || '',
    employeeName: employee?.name || '',
    details
  });
}

export async function listEmployees(db) {
  const [employees, balances, statuses] = await Promise.all([
    getDocs(collection(db, 'employees')),
    getDocs(collection(db, 'balances')),
    getDocs(collection(db, 'status'))
  ]);
  const balanceById = new Map(balances.docs.map((d) => [d.id, d.data()]));
  const openById = new Map(statuses.docs.map((d) => [d.id, d.data().openPunchId]));
  return employees.docs
    .map((d) => {
      const balance = balanceById.get(d.id) || {};
      return {
        id: d.id,
        name: d.data().name,
        email: d.data().email,
        active: d.data().active,
        openPunchId: openById.get(d.id) || null,
        balances: Object.fromEntries(BALANCE_FIELDS.map((f) => [f, balance[f] || 0]))
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function assertEmailFree(db, email, employeeId) {
  const login = await getDoc(doc(db, 'logins', email));
  if (login.exists() && login.data().employeeId !== employeeId) {
    throw new Error('Another employee already uses that email.');
  }
}

function setPin(batch, db, admin, employeeId, pin) {
  batch.set(doc(db, 'pins', employeeId), { pin, updatedAt: serverTimestamp(), updatedBy: admin });
  batch.delete(doc(db, 'unlocks', employeeId));
  batch.delete(doc(db, 'pinAttempts', employeeId));
  batch.delete(doc(db, 'pinGuesses', employeeId));
}

export async function addEmployee(db, admin, { name, email, balances }) {
  const ref = doc(collection(db, 'employees'));
  await assertEmailFree(db, email, ref.id);
  const pin = randomPin();
  const batch = writeBatch(db);
  batch.set(ref, { name, email, active: true, createdAt: serverTimestamp() });
  batch.set(doc(db, 'logins', email), { employeeId: ref.id, active: true });
  batch.set(doc(db, 'balances', ref.id), balances);
  setPin(batch, db, admin, ref.id, pin);
  log(batch, db, admin, 'Added employee', { id: ref.id, name }, email);
  await batch.commit();
  return { id: ref.id, pin };
}

export async function updateEmployee(db, admin, before, after) {
  await assertEmailFree(db, after.email, before.id);
  const changes = ['name', 'email', 'active']
    .filter((f) => before[f] !== after[f])
    .map((f) => `${f}: ${before[f]} -> ${after[f]}`);
  const balanceChanges = BALANCE_FIELDS.filter((f) => before.balances[f] !== after.balances[f]);
  changes.push(...balanceChanges.map((f) => `${f}: ${before.balances[f]} -> ${after.balances[f]}`));
  if (!changes.length) return;

  const batch = writeBatch(db);
  batch.set(
    doc(db, 'employees', before.id),
    { name: after.name, email: after.email, active: after.active },
    { merge: true }
  );
  if (before.email !== after.email) batch.delete(doc(db, 'logins', before.email));
  batch.set(doc(db, 'logins', after.email), { employeeId: before.id, active: after.active });
  if (balanceChanges.length) {
    batch.set(
      doc(db, 'balances', before.id),
      Object.fromEntries(balanceChanges.map((f) => [f, after.balances[f]])),
      { merge: true }
    );
  }
  log(batch, db, admin, 'Changed employee', { id: before.id, name: after.name }, changes.join('; '));
  await batch.commit();
}

export async function resetPin(db, admin, employee) {
  const pin = randomPin();
  const batch = writeBatch(db);
  setPin(batch, db, admin, employee.id, pin);
  log(batch, db, admin, 'Reset PIN', employee, '');
  await batch.commit();
  return pin;
}

export function savePunch(db, admin, employee, before, { inMs, outMs, note }) {
  const ref = before ? doc(db, 'punches', before.id) : doc(collection(db, 'punches'));
  const statusRef = doc(db, 'status', employee.id);
  return runTransaction(db, async (tx) => {
    const openId = (await tx.get(statusRef)).data()?.openPunchId || null;
    if (!outMs && openId && openId !== ref.id) {
      throw new Error('This person already has an open shift. Close that one first.');
    }
    tx.set(ref, {
      employeeId: employee.id,
      clockIn: Timestamp.fromMillis(inMs),
      clockOut: outMs ? Timestamp.fromMillis(outMs) : null,
      edited: true,
      note: note || `Edited by ${admin}`,
      closedAt: outMs ? serverTimestamp() : null
    });
    if (!outMs || openId === ref.id) {
      tx.set(statusRef, { openPunchId: outMs ? null : ref.id, updatedAt: serverTimestamp() });
    }
    const was = before ? `${whenText(before.inMs)} to ${whenText(before.outMs)} -> ` : '';
    log(tx, db, admin, before ? 'Changed punch' : 'Added punch', employee,
      `${was}${whenText(inMs)} to ${whenText(outMs)}`);
  });
}

export function deletePunch(db, admin, employee, punch) {
  const statusRef = doc(db, 'status', employee.id);
  return runTransaction(db, async (tx) => {
    const openId = (await tx.get(statusRef)).data()?.openPunchId || null;
    if (openId === punch.id) {
      tx.set(statusRef, { openPunchId: null, updatedAt: serverTimestamp() });
    }
    tx.delete(doc(db, 'punches', punch.id));
    log(tx, db, admin, 'Deleted punch', employee, `${whenText(punch.inMs)} to ${whenText(punch.outMs)}`);
  });
}

export function addLeaveDay(db, admin, employee, { date, type, days }) {
  const leaveRef = doc(db, 'leave', leaveIdOf(employee.id, date));
  const balanceRef = doc(db, 'balances', employee.id);
  const field = usedField(type);
  return runTransaction(db, async (tx) => {
    if ((await tx.get(leaveRef)).exists()) throw new Error(`${date} is already booked off.`);
    const used = (await tx.get(balanceRef)).data()?.[field] || 0;
    tx.set(balanceRef, { [field]: round2(used + days) }, { merge: true });
    tx.set(leaveRef, {
      employeeId: employee.id,
      date,
      type,
      days,
      note: `Added by ${admin}`,
      bookedAt: serverTimestamp(),
      bookedBy: admin
    });
    log(tx, db, admin, 'Added time off', employee, `${date} ${type} ${days} day`);
  });
}

export function deleteLeaveDay(db, admin, employee, leave) {
  const balanceRef = doc(db, 'balances', employee.id);
  const field = usedField(leave.type);
  return runTransaction(db, async (tx) => {
    const used = (await tx.get(balanceRef)).data()?.[field] || 0;
    tx.set(balanceRef, { [field]: round2(Math.max(0, used - leave.days)) }, { merge: true });
    tx.delete(doc(db, 'leave', leave.id));
    log(tx, db, admin, 'Removed time off', employee, `${leave.date} ${leave.type} ${leave.days} day`);
  });
}

export async function listAdmins(db) {
  const snap = await getDocs(collection(db, 'admins'));
  return snap.docs.map((d) => ({ email: d.id, name: d.data().name || '' }));
}

export async function addAdmin(db, admin, email, name) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'admins', email), { name, addedBy: admin, addedAt: serverTimestamp() });
  log(batch, db, admin, 'Added admin', null, email);
  await batch.commit();
}

export async function removeAdmin(db, admin, email) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'admins', email));
  log(batch, db, admin, 'Removed admin', null, email);
  await batch.commit();
}

export async function listChanges(db, count = 100) {
  const snap = await getDocs(query(collection(db, 'changeLog'), orderBy('at', 'desc'), limit(count)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data(), atMs: d.data().at.toMillis() }));
}

export async function exportAll(db) {
  const names = ['employees', 'logins', 'admins', 'balances', 'status', 'punches', 'leave', 'changeLog'];
  const parts = await Promise.all(names.map((n) => getDocs(collection(db, n))));
  const plain = (value) => {
    if (value instanceof Timestamp) return value.toDate().toISOString();
    if (Array.isArray(value)) return value.map(plain);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
    }
    return value;
  };
  return Object.fromEntries(
    names.map((n, i) => [n, Object.fromEntries(parts[i].docs.map((d) => [d.id, plain(d.data())]))])
  );
}
