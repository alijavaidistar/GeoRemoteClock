import { useState } from 'react';
import Shell from '../components/Shell.jsx';
import { COMPANY_DOMAIN } from '../config.js';
import { usingEmulators } from '../firebase.js';

function LocalLogin({ onLogin }) {
  const [email, setEmail] = useState(`amy@${COMPANY_DOMAIN}`);
  return (
    <form
      className="local-login"
      onSubmit={(e) => {
        e.preventDefault();
        onLogin(email.trim());
      }}
    >
      <label htmlFor="localEmail">Local test sign-in</label>
      <input id="localEmail" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button className="btn-cancel" type="submit">
        Sign in as this person
      </button>
    </form>
  );
}

export default function LoginPage({ session }) {
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    await session.signIn();
    setBusy(false);
  }

  return (
    <Shell>
      <div className="login-box">
        <img src="/logo-mark.png" alt="Geometris" />
        <h2>Welcome to Work</h2>
        <p>Sign in with your @{COMPANY_DOMAIN} Google account.</p>
        <button className="btn-primary wide" type="button" disabled={busy} onClick={start}>
          {busy ? 'Waiting for Google…' : 'Sign in with Google'}
        </button>
        {session.message && (
          <div className="form-error" role="alert">
            {session.message}
          </div>
        )}
        {usingEmulators && <LocalLogin onLogin={session.signInLocally} />}
      </div>
    </Shell>
  );
}
