import {
  collection, doc, getDoc, getDocs, orderBy, query, serverTimestamp, Timestamp, where, writeBatch
} from 'firebase/firestore';
import { addDays, officeDayStart } from '../lib/time.js';

export function toPunch(snap) {
  const d = snap.data();
  return {
    id: snap.id,
    employeeId: d.employeeId,
    inMs: d.clockIn.toMillis(),
    outMs: d.clockOut ? d.clockOut.toMillis() : 0,
    edited: d.edited,
    note: d.note
  };
}

function newPunch(employeeId) {
  return {
    employeeId,
    clockIn: serverTimestamp(),
    clockOut: null,
    edited: false,
    note: '',
    closedAt: null
  };
}

function setOpen(batch, db, employeeId, openPunchId) {
  batch.set(doc(db, 'status', employeeId), { openPunchId, updatedAt: serverTimestamp() });
}

export async function getOpenPunch(db, employeeId) {
  const status = await getDoc(doc(db, 'status', employeeId));
  const openId = status.data()?.openPunchId;
  if (!openId) return null;
  return toPunch(await getDoc(doc(db, 'punches', openId)));
}

export async function clockIn(db, employeeId) {
  const ref = doc(collection(db, 'punches'));
  const batch = writeBatch(db);
  batch.set(ref, newPunch(employeeId));
  setOpen(batch, db, employeeId, ref.id);
  await batch.commit();
  return toPunch(await getDoc(ref));
}

export async function clockOut(db, employeeId, punchId) {
  const ref = doc(db, 'punches', punchId);
  const batch = writeBatch(db);
  batch.update(ref, { clockOut: serverTimestamp(), closedAt: serverTimestamp() });
  setOpen(batch, db, employeeId, null);
  await batch.commit();
  return toPunch(await getDoc(ref));
}

export async function closeForgotten(db, employeeId, punchId, outMs, note) {
  const oldRef = doc(db, 'punches', punchId);
  const newRef = doc(collection(db, 'punches'));
  const batch = writeBatch(db);
  batch.update(oldRef, {
    clockOut: Timestamp.fromMillis(outMs),
    closedAt: serverTimestamp(),
    edited: true,
    note
  });
  batch.set(newRef, newPunch(employeeId));
  setOpen(batch, db, employeeId, newRef.id);
  await batch.commit();
  const [fixed, opened] = await Promise.all([getDoc(oldRef), getDoc(newRef)]);
  return { fixed: toPunch(fixed), opened: toPunch(opened) };
}

export async function listPunches(db, { start, end, employeeId }) {
  const filters = [
    where('clockIn', '>=', Timestamp.fromMillis(officeDayStart(start))),
    where('clockIn', '<', Timestamp.fromMillis(officeDayStart(addDays(end, 1)))),
    orderBy('clockIn')
  ];
  if (employeeId) filters.unshift(where('employeeId', '==', employeeId));
  const snap = await getDocs(query(collection(db, 'punches'), ...filters));
  return snap.docs.map(toPunch);
}
