import {
  collection, doc, getDoc, getDocs, orderBy, query, runTransaction, serverTimestamp, where
} from 'firebase/firestore';
import { LEAVE_BATCH_DAYS } from '../config.js';
import { usesBalance } from '../lib/leave.js';
import { round2 } from '../lib/time.js';

export const usedField = (type) => (type === 'PTO' ? 'ptoUsed' : 'sickUsed');
export const leaveIdOf = (employeeId, date) => `${employeeId}_${date}`;

export function toLeave(snap) {
  const d = snap.data();
  return { id: snap.id, employeeId: d.employeeId, date: d.date, type: d.type, days: d.days, note: d.note };
}

export async function getBalances(db, employeeId) {
  const snap = await getDoc(doc(db, 'balances', employeeId));
  const d = snap.data() || {};
  return {
    ptoGranted: d.ptoGranted || 0,
    ptoUsed: d.ptoUsed || 0,
    sickGranted: d.sickGranted || 0,
    sickUsed: d.sickUsed || 0
  };
}

export async function listLeave(db, { start, end, employeeId }) {
  const filters = [where('date', '>=', start), orderBy('date')];
  if (end) filters.splice(1, 0, where('date', '<=', end));
  if (employeeId) filters.unshift(where('employeeId', '==', employeeId));
  const snap = await getDocs(query(collection(db, 'leave'), ...filters));
  return snap.docs.map(toLeave);
}

function bookBatch(db, employeeId, email, type, dates) {
  const balanceRef = doc(db, 'balances', employeeId);
  const field = usedField(type);
  return runTransaction(db, async (tx) => {
    if (usesBalance(type)) {
      const balance = (await tx.get(balanceRef)).data();
      tx.update(balanceRef, {
        [field]: round2(balance[field] + dates.length),
        lastChange: {
          action: 'book',
          type,
          ids: dates.map((d) => leaveIdOf(employeeId, d)),
          at: serverTimestamp()
        }
      });
    }
    dates.forEach((date) => {
      tx.set(doc(db, 'leave', leaveIdOf(employeeId, date)), {
        employeeId,
        date,
        type,
        days: 1,
        note: 'Booked by employee',
        bookedAt: serverTimestamp(),
        bookedBy: email
      });
    });
  });
}

export async function bookLeave(db, employeeId, email, type, dates) {
  const booked = [];
  for (let i = 0; i < dates.length; i += LEAVE_BATCH_DAYS) {
    const part = dates.slice(i, i + LEAVE_BATCH_DAYS);
    try {
      await bookBatch(db, employeeId, email, type, part);
    } catch (error) {
      return { booked, error };
    }
    booked.push(...part);
  }
  return { booked, error: null };
}

export function cancelLeave(db, employeeId, leaveId) {
  const balanceRef = doc(db, 'balances', employeeId);
  const leaveRef = doc(db, 'leave', leaveId);
  return runTransaction(db, async (tx) => {
    const day = (await tx.get(leaveRef)).data();
    if (usesBalance(day.type)) {
      const balance = (await tx.get(balanceRef)).data();
      const field = usedField(day.type);
      tx.update(balanceRef, {
        [field]: Math.max(0, balance[field] - day.days),
        lastChange: { action: 'cancel', type: day.type, ids: [leaveId], at: serverTimestamp() }
      });
    }
    tx.delete(leaveRef);
  });
}
