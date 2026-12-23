import { useState } from 'react';
import { deletePunch, savePunch } from '../../data/admin.js';
import { db } from '../../firebase.js';
import { shiftHours } from '../../lib/punch.js';
import { msToOfficeInput, officeInputToMs } from '../../lib/time.js';
import Modal from '../Modal.jsx';

const DAY_MS = 86400000;

export default function PunchEditor({ admin, employees, employee, punch, onClose, onSaved }) {
  const [who, setWho] = useState(employee?.id || '');
  const [start, setStart] = useState(punch ? msToOfficeInput(punch.inMs) : '');
  const [end, setEnd] = useState(punch?.outMs ? msToOfficeInput(punch.outMs) : '');
  const [note, setNote] = useState(punch?.note || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const person = employees.find((e) => e.id === who);
  const inMs = punch && start === msToOfficeInput(punch.inMs) ? punch.inMs : officeInputToMs(start);
  const outMs = punch?.outMs && end === msToOfficeInput(punch.outMs) ? punch.outMs : officeInputToMs(end);

  async function run(work) {
    setBusy(true);
    setError('');
    try {
      await work();
      onSaved();
    } catch (err) {
      setError(err.code ? 'Could not save that. Please try again.' : err.message);
      setBusy(false);
    }
  }

  function save(e) {
    e.preventDefault();
    if (!person) return setError('Choose an employee.');
    if (!inMs) return setError('Enter the clock-in time.');
    if (outMs && outMs <= inMs) return setError('The clock-out time has to be after the clock-in time.');
    if (outMs && outMs - inMs > DAY_MS) return setError('A shift cannot be longer than 24 hours.');
    if (Math.max(inMs, outMs) > Date.now() + 60000) return setError('That time has not happened yet.');
    return run(() => savePunch(db, admin, person, punch || null, { inMs, outMs, note: note.trim() }));
  }

  function remove() {
    if (!window.confirm(`Delete this punch for ${person.name}? This cannot be undone.`)) return;
    run(() => deletePunch(db, admin, person, punch));
  }

  return (
    <Modal title="Punch" onClose={onClose} busy={busy}>
      <form onSubmit={save}>
        <h2>{punch ? 'Edit punch' : 'Add punch'}</h2>
        <p className="modal-subtitle">{person && punch ? `${person.name}. ` : ''}All times are Houston time.</p>

        {!punch && (
          <label className="field">
            <span className="field-label">Employee</span>
            <select value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Choose…</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span className="field-label">Clock in</span>
          <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Clock out (empty means still in)</span>
          <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Note</span>
          <input type="text" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {outMs > inMs && inMs > 0 && <div className="missed-preview">Shift: {shiftHours(inMs, outMs)} hrs</div>}

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button className="btn-primary" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button className="btn-cancel" type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          {punch && (
            <button className="btn-danger" type="button" disabled={busy} onClick={remove}>
              Delete
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
