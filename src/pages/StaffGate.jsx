import { useCallback, useEffect, useState } from 'react';
import Shell from '../components/Shell.jsx';
import { getPinState, getUnlock, lockNow, submitPin } from '../data/pin.js';
import { db } from '../firebase.js';
import StaffPage from './StaffPage.jsx';

function lockedText(until) {
  const time = new Date(until).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `Too many wrong tries. Try again after ${time}, or ask an admin to reset your PIN.`;
}

function PinForm({ session, onUnlocked }) {
  const { employee } = session.profile;
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getPinState(db, employee.id)
      .then((s) => s.lockedUntil && setError(lockedText(s.lockedUntil)))
      .catch(() => {});
  }, [employee.id]);

  async function submit(e) {
    e.preventDefault();
    if (!pin || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await submitPin(db, employee.id, pin, session.authTime);
      if (result.ok) {
        onUnlocked(result.until);
        return;
      }
      setError(
        result.lockedUntil
          ? lockedText(result.lockedUntil)
          : `Wrong PIN. ${result.left} ${result.left === 1 ? 'try' : 'tries'} left.`
      );
    } catch {
      setError('Could not check your PIN. Check your internet and try again.');
    }
    setPin('');
    setBusy(false);
  }

  return (
    <form className="login-box" onSubmit={submit}>
      <img src="/logo-mark.png" alt="" />
      <h2>Hi, {employee.name}</h2>
      <p>Enter your PIN to continue.</p>
      <input
        className="pin-input"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={8}
        aria-label="PIN"
        autoFocus
        value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
      />
      <button className="btn-primary wide" type="submit" disabled={busy || !pin}>
        {busy ? 'Checking…' : 'Continue'}
      </button>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
    </form>
  );
}

export default function StaffGate({ session }) {
  const { employee, isAdmin } = session.profile;
  const [until, setUntil] = useState(null);

  useEffect(() => {
    getUnlock(db, employee.id, session.authTime)
      .then(setUntil)
      .catch(() => setUntil(0));
  }, [employee.id, session.authTime]);

  useEffect(() => {
    if (!until) return undefined;
    const timer = setTimeout(() => setUntil(0), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);

  const relock = useCallback(() => setUntil(0), []);

  async function lock() {
    setUntil(0);
    await lockNow(db, employee.id).catch(() => {});
  }

  const links = isAdmin ? [{ to: '/admin', label: 'Admin' }] : [];

  if (until === null) {
    return (
      <Shell session={session} links={links}>
        <div className="loading">Loading…</div>
      </Shell>
    );
  }

  if (!until) {
    return (
      <Shell session={session} links={links}>
        <PinForm session={session} onUnlocked={setUntil} />
      </Shell>
    );
  }

  return (
    <Shell
      session={session}
      links={links}
      actions={
        <button className="btn-plain" type="button" onClick={lock}>
          Lock
        </button>
      }
    >
      <StaffPage session={session} onLocked={relock} />
    </Shell>
  );
}
