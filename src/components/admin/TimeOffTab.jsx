import { useCallback, useEffect, useState } from 'react';
import { addLeaveDay, deleteLeaveDay } from '../../data/admin.js';
import { listLeave } from '../../data/leave.js';
import { db } from '../../firebase.js';
import { LEAVE_LABEL, LEAVE_TYPES } from '../../lib/leave.js';
import { isYmd, officeDate, shortDate } from '../../lib/time.js';
import { LeavePill } from '../Tables.jsx';

export default function TimeOffTab({ admin, employees, refresh, memory }) {
  const today = officeDate(Date.now());
  const [leave, setLeave] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ who: '', date: today, type: 'PTO', days: '1' });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const load = useCallback(async () => {
    try {
      setLeave(await listLeave(db, { start: today }));
    } catch {
      setError('Could not load time off. Check your internet and try again.');
    }
  }, [today]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(employeeId, work) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(err.code ? 'Could not save that. Please try again.' : err.message);
    }
    setBusy(false);
    memory.clear();
    load();
    refresh(employeeId);
  }

  function add(e) {
    e.preventDefault();
    const person = employees.find((x) => x.id === form.who);
    if (!person) return setError('Choose an employee.');
    if (!isYmd(form.date)) return setError('Pick a valid date.');
    return run(person.id, () => addLeaveDay(db, admin, person, { date: form.date, type: form.type, days: Number(form.days) }));
  }

  function remove(day) {
    const person = employees.find((x) => x.id === day.employeeId) || { id: day.employeeId, name: '' };
    if (!window.confirm(`Remove ${LEAVE_LABEL[day.type]} on ${shortDate(day.date)} for ${person.name}?`)) return;
    run(person.id, () => deleteLeaveDay(db, admin, person, day));
  }

  const nameOf = (id) => employees.find((e) => e.id === id)?.name || 'Unknown';

  return (
    <>
      <div className="card">
        <h3>Add time off</h3>
        <form className="inline-form" onSubmit={add}>
          <select aria-label="Employee" value={form.who} onChange={set('who')}>
            <option value="">Employee…</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <input aria-label="Date" type="date" value={form.date} onChange={set('date')} />
          <select aria-label="Type" value={form.type} onChange={set('type')}>
            {LEAVE_TYPES.map((type) => (
              <option key={type} value={type}>
                {LEAVE_LABEL[type]}
              </option>
            ))}
          </select>
          <select aria-label="Length" value={form.days} onChange={set('days')}>
            <option value="1">Full day</option>
            <option value="0.5">Half day</option>
          </select>
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Add'}
          </button>
        </form>
        <p className="muted">Any date works here, including past days. PTO and sick days update the balance. Unpaid time off and travel do not.</p>
        {error && (
          <div className="notice bad" role="alert">
            {error}
          </div>
        )}
      </div>

      <div className="table-title">Today and later</div>
      {!leave && !error && <div className="empty">Loading…</div>}
      {leave?.length === 0 && <div className="empty">No time off booked from today on.</div>}
      {leave?.length > 0 && (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Employee</th>
                <th>Type</th>
                <th>Length</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {leave.map((l) => (
                <tr key={l.id}>
                  <td>{shortDate(l.date)}</td>
                  <td>{nameOf(l.employeeId)}</td>
                  <td>
                    <LeavePill type={l.type} />
                  </td>
                  <td>{l.days === 1 ? 'Full day' : `${l.days} day`}</td>
                  <td className="row-actions">
                    <button className="link danger" type="button" disabled={busy} onClick={() => remove(l)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
