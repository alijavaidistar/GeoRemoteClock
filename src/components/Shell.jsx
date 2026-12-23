import { Link } from 'react-router-dom';
import { Legal, Wordmark } from './Brand.jsx';

export default function Shell({ session, badge, links = [], actions, wide, children }) {
  return (
    <>
      <header className="topbar">
        <div className="topbar-brand">
          <Wordmark />
          {badge && <span className="badge">{badge}</span>}
        </div>
        <div className="topbar-actions">
          {links.map((l) => (
            <Link key={l.to} className="btn quiet" to={l.to}>
              {l.label}
            </Link>
          ))}
          {actions}
          <button className="btn quiet" type="button" onClick={session.signOut}>
            Sign out
          </button>
        </div>
      </header>
      <main className={`page ${wide ? 'wide' : ''}`}>{children}</main>
      <footer className="page-foot">
        <Legal />
      </footer>
    </>
  );
}
