import { useEffect, useState } from 'react';
import { listChanges, whenText } from '../../data/admin.js';
import { db } from '../../firebase.js';

export default function ChangesTab() {
  const [changes, setChanges] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    listChanges(db)
      .then(setChanges)
      .catch(() => setError('Could not load the change log. Check your internet and try again.'));
  }, []);

  if (error) return <div className="form-error">{error}</div>;
  if (!changes) return <div className="loading">Loading…</div>;
  if (!changes.length) return <div className="empty-msg">No admin changes yet.</div>;

  return (
    <>
      <div className="sess-title">Last {changes.length} admin changes</div>
      <div className="table-wrap">
        <table className="list">
          <thead>
            <tr>
              <th>When</th>
              <th>Admin</th>
              <th>Change</th>
              <th>Employee</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((c) => (
              <tr key={c.id}>
                <td>{whenText(c.atMs)}</td>
                <td>{c.by}</td>
                <td>{c.action}</td>
                <td>{c.employeeName || '-'}</td>
                <td className="note-cell">{c.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
