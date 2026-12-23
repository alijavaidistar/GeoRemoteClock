import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Shell from './components/Shell.jsx';
import LoginPage from './pages/LoginPage.jsx';
import { useSession } from './useSession.js';

const AdminPage = lazy(() => import('./pages/AdminPage.jsx'));
const StaffGate = lazy(() => import('./pages/StaffGate.jsx'));

export default function App() {
  const session = useSession();

  if (session.status === 'loading') {
    return (
      <Shell>
        <div className="loading">Loading…</div>
      </Shell>
    );
  }

  if (session.status === 'signedOut') return <LoginPage session={session} />;

  if (session.status === 'failed') {
    return (
      <Shell session={session}>
        <div className="empty-msg">{session.message}</div>
      </Shell>
    );
  }

  const { isAdmin, employee, email } = session.profile;

  if (!isAdmin && !employee) {
    return (
      <Shell session={session}>
        <div className="login-box">
          <img src="/logo-mark.png" alt="" />
          <h2>No access yet</h2>
          <p>
            {email} is not on the staff list. Ask an admin to add you, then sign in again.
          </p>
        </div>
      </Shell>
    );
  }

  const home = isAdmin ? '/admin' : '/clock';

  return (
    <Suspense fallback={<div className="loading">Loading…</div>}>
      <Routes>
        <Route path="/clock" element={employee ? <StaffGate session={session} /> : <Navigate to={home} replace />} />
        <Route path="/admin" element={isAdmin ? <AdminPage session={session} /> : <Navigate to={home} replace />} />
        <Route path="*" element={<Navigate to={home} replace />} />
      </Routes>
    </Suspense>
  );
}
