import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(timer);
  }, []);
  const day = now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  const time = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  return <div className="datetime-pill">{`${day}  •  ${time}`}</div>;
}

export default function Shell({ session, badge, badgeClass = '', links = [], actions, wide, children }) {
  return (
    <>
      <header className="navbar">
        <div className="navbar-brand">
          <img className="logo-small" src="/logo-mark.png" alt="Geometris logo" />
          <h1>Geometris Clock</h1>
          {badge && <span className={`badge ${badgeClass}`}>{badge}</span>}
        </div>
        <div className="nav-actions">
          <Clock />
          {links.map((l) => (
            <Link key={l.to} className="btn-plain" to={l.to}>
              {l.label}
            </Link>
          ))}
          {actions}
          {session && (
            <button className="btn-plain" type="button" onClick={session.signOut}>
              Sign out
            </button>
          )}
        </div>
      </header>
      <main className={wide ? 'wide' : ''}>{children}</main>
      <footer>
        © 2026 Geometris LP.<span className="sep">|</span>Made by Ali Javaid<span className="sep">|</span>v
        {__APP_VERSION__}
      </footer>
    </>
  );
}
