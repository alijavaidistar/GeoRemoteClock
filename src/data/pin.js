import { deleteDoc, doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { MAX_PIN_TRIES, PIN_WINDOW_MINUTES, UNLOCK_MINUTES } from '../config.js';

const MINUTE_MS = 60000;

function denied(err) {
  return err?.code === 'permission-denied';
}

export function attemptState(data, nowMs) {
  if (!data) return { used: 0, open: false, lockedUntil: 0 };
  const endsAt = data.windowStart.toMillis() + PIN_WINDOW_MINUTES * MINUTE_MS;
  const open = nowMs < endsAt;
  const used = open ? data.count : 0;
  return { used, open, lockedUntil: used >= MAX_PIN_TRIES ? endsAt : 0 };
}

export async function getPinState(db, employeeId, nowMs = Date.now()) {
  const snap = await getDoc(doc(db, 'pinAttempts', employeeId));
  return attemptState(snap.data(), nowMs);
}

export async function getUnlock(db, employeeId, authTime, nowMs = Date.now()) {
  const snap = await getDoc(doc(db, 'unlocks', employeeId));
  if (!snap.exists() || snap.data().authTime !== authTime) return 0;
  const until = snap.data().at.toMillis() + UNLOCK_MINUTES * MINUTE_MS;
  return until > nowMs ? until : 0;
}

async function recordGuess(db, employeeId, pin) {
  const attempts = doc(db, 'pinAttempts', employeeId);
  const snap = await getDoc(attempts);
  const state = attemptState(snap.data(), Date.now());
  const plans = state.open ? ['next', 'first'] : ['first', 'next'];

  for (const plan of plans) {
    if (plan === 'next' && (!snap.exists() || snap.data().count >= MAX_PIN_TRIES)) continue;
    const count = plan === 'next' ? snap.data().count + 1 : 1;
    const batch = writeBatch(db);
    if (plan === 'next') batch.update(attempts, { count, lastAt: serverTimestamp() });
    else batch.set(attempts, { count, windowStart: serverTimestamp(), lastAt: serverTimestamp() });
    batch.set(doc(db, 'pinGuesses', employeeId), { guess: pin, at: serverTimestamp() });
    try {
      await batch.commit();
      return count;
    } catch (err) {
      if (!denied(err)) throw err;
    }
  }
  return 0;
}

export async function submitPin(db, employeeId, pin, authTime) {
  const count = await recordGuess(db, employeeId, pin);
  if (!count) {
    const { lockedUntil } = await getPinState(db, employeeId);
    return { ok: false, left: 0, lockedUntil };
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'unlocks', employeeId), { at: serverTimestamp(), authTime });
  batch.set(doc(db, 'pinAttempts', employeeId), {
    count: 0,
    windowStart: serverTimestamp(),
    lastAt: serverTimestamp()
  });
  batch.delete(doc(db, 'pinGuesses', employeeId));
  try {
    await batch.commit();
    return { ok: true, until: Date.now() + UNLOCK_MINUTES * MINUTE_MS };
  } catch (err) {
    if (!denied(err)) throw err;
    const { lockedUntil } = await getPinState(db, employeeId);
    return { ok: false, left: Math.max(0, MAX_PIN_TRIES - count), lockedUntil };
  }
}

export function lockNow(db, employeeId) {
  return deleteDoc(doc(db, 'unlocks', employeeId));
}
