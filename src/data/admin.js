import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp,
  Timestamp, writeBatch
} from 'firebase/firestore';
import { COMPANY_DOMAIN } from '../config.js';
import { LEAVE_LABEL, usesBalance } from '../lib/leave.js';
import { officeDate, officeTime, round2 } from '../lib/time.js';
import { leaveIdOf, usedField } from './leave.js';

const BALANCE_LABELS = {
  ptoGranted: 'time off given',
  ptoUsed: 'time off used',
  sickGranted: 'sick days given',
  sickUsed: 'sick days used'
};
const BALANCE_FIELDS = Object.keys(BALANCE_LABELS);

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

const noBalances = () => Object.fromEntries(BALANCE_FIELDS.map((f) => [f, 0]));

export async function listPeople(db) {
  const [employees, balances, statuses, admins] = await Promise.all(
    ['employees', 'balances', 'status', 'admins'].map((name) => getDocs(collection(db, name)))
  );
  const balanceById = new Map(balances.docs.map((d) => [d.id, d.data()]));
  const openById = new Map(statuses.docs.map((d) => [d.id, d.data().openPunchId]));
  const adminByEmail = new Map(admins.docs.map((d) => [d.id, d.data()]));
  const accessOf = (email) => {
    if (!adminByEmail.has(email)) return 'employee';
    return adminByEmail.get(email).level === 'super' ? 'super' : 'admin';
  };

  const registered = new Set();
  const people = employees.docs.map((d) => {
    const { name, email, active, jobRole = '' } = d.data();
    const balance = balanceById.get(d.id) || {};
    const access = accessOf(email);
    registered.add(email);
    return {
      id: d.id,
      registered: true,
      name,
      email,
      active,
      jobRole,
      access,
      openPunchId: openById.get(d.id) || null,
      balances: { ...noBalances(), ...Object.fromEntries(BALANCE_FIELDS.map((f) => [f, balance[f] || 0])) }
    };
  });

  adminByEmail.forEach(({ name }, email) => {
    if (registered.has(email)) return;
    people.push({
      id: `admin:${email}`,
      registered: false,
      name: name || email,
      email,
      active: true,
      jobRole: '',
      access: accessOf(email),
      openPunchId: null,
      balances: noBalances()
    });
  });

  return people.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getStanding(db, employeeId) {
  const [balance, status] = await Promise.all(
    ['balances', 'status'].map((name) => getDoc(doc(db, name, employeeId)))
  );
  return {
    openPunchId: status.data()?.openPunchId || null,
    balances: Object.fromEntries(BALANCE_FIELDS.map((f) => [f, balance.data()?.[f] || 0]))
  };
}

async function assertEmailFree(db, email, employeeId) {
  const login = await getDoc(doc(db, 'logins', email));
  if (login.exists() && login.data().employeeId !== employeeId) {
    throw new Error('Another employee already uses that email.');
  }
}

function saveAccess(batch, db, admin, before, after) {
  const was = before && before.access !== 'employee' ? before.email : '';
  const will = after.active && after.access !== 'employee' ? after.email : '';
  if (was === will && (!will || before.access === after.access)) return;
  if (was && was !== will) batch.delete(doc(db, 'admins', was));
  if (will) {
    batch.set(doc(db, 'admins', will), {
      name: after.name,
      level: after.access,
      addedBy: admin,
      addedAt: serverTimestamp()
    });
  }
}

export async function addEmployee(db, admin, after, adminOnly = null) {
  const ref = doc(collection(db, 'employees'));
  const { name, email, jobRole, access, balances } = after;
  await assertEmailFree(db, email, ref.id);
  const batch = writeBatch(db);
  batch.set(ref, { name, email, active: true, jobRole, createdAt: serverTimestamp() });
  batch.set(doc(db, 'logins', email), { employeeId: ref.id, active: true });
  batch.set(doc(db, 'balances', ref.id), balances);
  saveAccess(batch, db, admin, adminOnly, { ...after, active: true });
  log(batch, db, admin, 'Added employee', { id: ref.id, name }, `${email}; access: ${access}; job role: ${jobRole}`);
  await batch.commit();
  return ref.id;
}

export async function updateEmployee(db, admin, before, wanted) {
  const after = wanted.active ? wanted : { ...wanted, access: 'employee' };
  await assertEmailFree(db, after.email, before.id);
  const labels = { name: 'name', email: 'email', active: 'active', jobRole: 'job role', access: 'access' };
  const changes = Object.keys(labels)
    .filter((f) => before[f] !== after[f])
    .map((f) => `${labels[f]}: ${before[f] === '' ? 'none' : before[f]} -> ${after[f]}`);
  const balanceChanges = BALANCE_FIELDS.filter((f) => before.balances[f] !== after.balances[f]);
  changes.push(...balanceChanges.map((f) => `${BALANCE_LABELS[f]}: ${before.balances[f]} -> ${after.balances[f]}`));
  if (!changes.length) return;

  const batch = writeBatch(db);
  batch.set(
    doc(db, 'employees', before.id),
    { name: after.name, email: after.email, active: after.active, jobRole: after.jobRole },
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
  saveAccess(batch, db, admin, before, after);
  log(batch, db, admin, 'Changed employee', { id: before.id, name: after.name }, changes.join('; '));
  await batch.commit();
}

export function savePunch(db, admin, employee, before, { inMs, outMs, note }) {
  const ref = doc(db, 'punches', before.id);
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
    log(tx, db, admin, 'Changed punch', employee,
      `${whenText(before.inMs)} to ${whenText(before.outMs)} -> ${whenText(inMs)} to ${whenText(outMs)}`);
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
    if (usesBalance(type)) {
      const used = (await tx.get(balanceRef)).data()?.[field] || 0;
      tx.set(balanceRef, { [field]: round2(used + days) }, { merge: true });
    }
    tx.set(leaveRef, {
      employeeId: employee.id,
      date,
      type,
      days,
      note: `Added by ${admin}`,
      bookedAt: serverTimestamp(),
      bookedBy: admin
    });
    log(tx, db, admin, 'Added time off', employee, `${date} ${LEAVE_LABEL[type]} ${days} day`);
  });
}

export function deleteLeaveDay(db, admin, employee, leave) {
  const balanceRef = doc(db, 'balances', employee.id);
  const field = usedField(leave.type);
  return runTransaction(db, async (tx) => {
    if (usesBalance(leave.type)) {
      const used = (await tx.get(balanceRef)).data()?.[field] || 0;
      tx.set(balanceRef, { [field]: round2(Math.max(0, used - leave.days)) }, { merge: true });
    }
    tx.delete(doc(db, 'leave', leave.id));
    log(tx, db, admin, 'Removed time off', employee, `${leave.date} ${LEAVE_LABEL[leave.type]} ${leave.days} day`);
  });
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
