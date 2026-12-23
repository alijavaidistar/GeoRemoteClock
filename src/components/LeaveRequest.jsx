import { useState } from 'react';
import { bookLeave } from '../data/leave.js';
import { db } from '../firebase.js';
import { balanceOf, checkLeave, dayWord, LEAVE_LABEL, leaveWindow } from '../lib/leave.js';
import { shortDate } from '../lib/time.js';
import Modal, { Result } from './Modal.jsx';

export default function LeaveRequest({ employeeId, email, today, balances, booked, onClose, onChanged }) {
  const [type, setType] = useState('PTO');
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const limits = leaveWindow(type, today);

  function pickType(next) {
    setType(next);
    setStart(today);
    setEnd(today);
    setError('');
  }

  function pickStart(value) {
    setStart(value);
    if (!end || end < value) setEnd(value);
    setError('');
  }

  async function submit(e) {
    e.preventDefault();
    const taken = Object.fromEntries(booked.map((l) => [l.date, l.type]));
    const check = checkLeave({ type, start, end, today, taken, balances });
    if (check.error) {
      setError(check.error);
      return;
    }
    const before = balanceOf(balances, type).remaining;
    setBusy(true);
    const result = await bookLeave(db, employeeId, email, type, check.dates);
    setBusy(false);
    if (result.booked.length) onChanged();
    if (result.error && !result.booked.length) {
      setError('Could not save those days, so nothing was charged. Please try again.');
      return;
    }
    setDone({ ...result, skippedWeekend: check.skippedWeekend, asked: check.dates.length, left: before - result.booked.length });
  }

  if (done) {
    const { booked: days, asked, skippedWeekend, left } = done;
    const span = days.length === 1 ? shortDate(days[0]) : `${shortDate(days[0])} to ${shortDate(days.at(-1))}`;
    return (
      <Modal title="Time Off" onClose={onClose}>
        <Result kind={days.length < asked ? 'error' : 'success'} title={days.length < asked ? 'Only partly booked' : `${LEAVE_LABEL[type]} booked`}>
          {span}
          <br />
          {dayWord(days.length)}
          {skippedWeekend > 0 && ` (${skippedWeekend} weekend ${skippedWeekend === 1 ? 'day' : 'days'} skipped)`}
          <br />
          {days.length < asked
            ? `${dayWord(asked - days.length)} could not be saved and was not charged. Please request the rest again.`
            : `${dayWord(left)} left.`}
        </Result>
      </Modal>
    );
  }

  return (
    <Modal title="Time Off" onClose={onClose} busy={busy}>
      <form onSubmit={submit}>
        <h2>Request Time Off</h2>
        <p className="modal-subtitle">Weekends are never charged – only Mon–Fri counts.</p>

        <span className="field-label">Type</span>
        <div className="type-row">
          <button type="button" className={`type-btn ${type === 'PTO' ? 'active' : ''}`} onClick={() => pickType('PTO')}>
            PTO
          </button>
          <button
            type="button"
            className={`type-btn sick ${type === 'SICK' ? 'active' : ''}`}
            onClick={() => pickType('SICK')}
          >
            Sick Leave
          </button>
        </div>

        <div className="date-row">
          <label className="date-col">
            <span className="field-label">First day</span>
            <input type="date" required min={limits.min} max={limits.max} value={start} onChange={(e) => pickStart(e.target.value)} />
          </label>
          <label className="date-col">
            <span className="field-label">Last day</span>
            <input
              type="date"
              required
              min={limits.min}
              max={limits.max}
              value={end}
              onChange={(e) => {
                setEnd(e.target.value);
                setError('');
              }}
            />
          </label>
        </div>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button className="btn-primary" type="submit" disabled={busy}>
            {busy ? 'Submitting…' : 'Submit'}
          </button>
          <button className="btn-cancel" type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
