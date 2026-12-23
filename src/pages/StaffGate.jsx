import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Splash } from '../components/Brand.jsx';
import Gate from '../components/Gate.jsx';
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
  const field = useRef(null);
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
    field.current?.focus();
  }

  return (
    <form onSubmit={submit}>
      <h1>Hi, {employee.name.split(' ')[0]}</h1>
      <p className="lead" id="pinHelp">
        Enter your PIN to open your clock.
      </p>
      <input
        ref={field}
        className="pin-input"
        type="password"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={8}
        aria-label="PIN"
        aria-describedby="pinHelp"
        autoFocus
        value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
      />
      <button className="btn primary block" type="submit" disabled={busy || !pin}>
        {busy ? 'Checking…' : 'Continue'}
      </button>
      {error && (
        <div className="notice bad" role="alert">
          {error}
        </div>
      )}
      <p className="gate-switch">
        Signed in as {session.profile.email}.{' '}
        <button className="link" type="button" onClick={session.signOut}>
          Not you?
        </button>
        {session.profile.isAdmin && (
          <>
            {' '}
            <Link className="link" to="/admin">
              Go to admin
            </Link>
          </>
        )}
      </p>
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
    return <Splash />;
  }

  if (!until) {
    return (
      <Gate>
        <PinForm session={session} onUnlocked={setUntil} />
      </Gate>
    );
  }

  return (
    <Shell
      session={session}
      links={links}
      actions={
        <button className="btn quiet" type="button" onClick={lock}>
          Lock
        </button>
      }
    >
      <StaffPage session={session} onLocked={relock} />
    </Shell>
  );
}
