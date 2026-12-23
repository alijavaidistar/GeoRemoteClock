import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Splash } from './components/Brand.jsx';
import Gate from './components/Gate.jsx';
import LoginPage from './pages/LoginPage.jsx';
import { useSession } from './useSession.js';

const AdminPage = lazy(() => import('./pages/AdminPage.jsx'));
const StaffGate = lazy(() => import('./pages/StaffGate.jsx'));

export default function App() {
  const session = useSession();

  if (session.status === 'loading') return <Splash />;

  if (session.status === 'signedOut') return <LoginPage session={session} />;

  if (session.status === 'failed') {
    return (
      <Gate>
        <h1>Something went wrong</h1>
        <p className="lead">{session.message}</p>
        <div className="btn-row">
          <button className="btn primary" type="button" onClick={() => window.location.reload()}>
            Try again
          </button>
          <button className="btn" type="button" onClick={session.signOut}>
            Sign out
          </button>
        </div>
      </Gate>
    );
  }

  const { isAdmin, employee, email } = session.profile;

  if (!isAdmin && !employee) {
    return (
      <Gate>
        <h1>No access yet</h1>
        <p className="lead">{email} is not on the staff list. Ask an admin to add you, then sign in again.</p>
        <button className="btn primary" type="button" onClick={session.signOut}>
          Use another account
        </button>
      </Gate>
    );
  }

  const home = isAdmin ? '/admin' : '/clock';

  return (
    <Suspense fallback={<Splash />}>
      <Routes>
        <Route path="/clock" element={employee ? <StaffGate session={session} /> : <Navigate to={home} replace />} />
        <Route path="/admin" element={isAdmin ? <AdminPage session={session} /> : <Navigate to={home} replace />} />
        <Route path="*" element={<Navigate to={home} replace />} />
      </Routes>
    </Suspense>
  );
}
