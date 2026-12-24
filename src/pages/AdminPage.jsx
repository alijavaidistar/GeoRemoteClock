import { useCallback, useEffect, useState } from 'react';
import ChangesTab from '../components/admin/ChangesTab.jsx';
import EmployeesTab from '../components/admin/EmployeesTab.jsx';
import ReportsTab from '../components/admin/ReportsTab.jsx';
import TimeOffTab from '../components/admin/TimeOffTab.jsx';
import Shell from '../components/Shell.jsx';
import { getStanding, listPeople } from '../data/admin.js';
import { db } from '../firebase.js';
import { createMemory } from '../lib/memory.js';

const TABS = [
  ['reports', 'Reports', ReportsTab],
  ['employees', 'Employees', EmployeesTab],
  ['timeoff', 'Time off', TimeOffTab],
  ['changes', 'Change log', ChangesTab]
];

export default function AdminPage({ session }) {
  const [tab, setTab] = useState('reports');
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  const [memory] = useState(() => createMemory());

  const refresh = useCallback(async (employeeId) => {
    try {
      if (employeeId) {
        const standing = await getStanding(db, employeeId);
        setPeople((all) => all.map((p) => (p.id === employeeId ? { ...p, ...standing } : p)));
      } else {
        setPeople(await listPeople(db));
      }
      setError('');
    } catch {
      setError('Could not load the staff list. Check your internet and try again.');
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const Current = TABS.find(([key]) => key === tab)[2];

  return (
    <Shell
      session={session}
      badge={session.profile.isSuper ? 'SUPER ADMIN' : 'ADMIN'}
      wide
      links={session.profile.employee ? [{ to: '/clock', label: 'My clock' }] : []}
    >
      <nav className="tabs" aria-label="Admin sections">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" className={key === tab ? 'active' : ''} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <div className="notice bad" role="alert">
          {error}
        </div>
      )}
      {people ? (
        <Current
          admin={session.profile.email}
          isSuper={session.profile.isSuper}
          people={people}
          employees={people.filter((p) => p.registered)}
          refresh={refresh}
          memory={memory}
        />
      ) : (
        !error && <div className="empty">Loading…</div>
      )}
    </Shell>
  );
}
