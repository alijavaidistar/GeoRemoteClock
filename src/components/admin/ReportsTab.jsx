import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteLeaveDay } from '../../data/admin.js';
import { listLeave } from '../../data/leave.js';
import { listPunches } from '../../data/punches.js';
import { db } from '../../firebase.js';
import { reportRows, saveFile, toCsv } from '../../lib/download.js';
import { balanceOf, dayWord } from '../../lib/leave.js';
import { buildReport } from '../../lib/report.js';
import { officeDate, rangeFor, round2 } from '../../lib/time.js';
import PeriodNav from '../PeriodNav.jsx';
import { LeaveTable, SessionTable, Total } from '../Tables.jsx';
import PunchEditor from './PunchEditor.jsx';

function Stat({ value, label }) {
  return (
    <div className="stat-box">
      <div className="stat-num">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function groupById(items) {
  const out = new Map();
  items.forEach((item) => out.set(item.employeeId, [...(out.get(item.employeeId) || []), item]));
  return out;
}

export default function ReportsTab({ admin, employees, refresh }) {
  const today = officeDate(Date.now());
  const [view, setView] = useState({ mode: 'period', offset: 0 });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const latest = useRef(0);
  const range = rangeFor(today, view.mode, view.offset);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const span = { start: range.start, end: range.end };
      const [punches, leave] = await Promise.all([listPunches(db, span), listLeave(db, span)]);
      if (turn !== latest.current) return;
      setData({ ...span, punches: groupById(punches), leave: groupById(leave) });
      setError('');
    } catch {
      if (turn === latest.current) setError('Could not load the report. Check your internet and try again.');
    }
  }, [range.start, range.end]);

  useEffect(() => {
    load();
  }, [load]);

  const changed = useCallback(() => {
    load();
    refresh();
  }, [load, refresh]);

  async function removeLeave(employee, day) {
    if (!window.confirm(`Remove ${day.type} on ${day.date} for ${employee.name}? The day goes back to their balance.`)) return;
    try {
      await deleteLeaveDay(db, admin, employee, day);
    } catch {
      window.alert('Could not remove that day. Please try again.');
    }
    changed();
  }

  const ready = data && data.start === range.start && data.end === range.end;
  const people = ready
    ? employees
        .filter((e) => data.punches.has(e.id) || data.leave.has(e.id))
        .map((employee) => ({
          employee,
          report: buildReport(data.punches.get(employee.id) || [], data.leave.get(employee.id) || [])
        }))
    : [];
  const sum = (key) => round2(people.reduce((n, p) => n + p.report[key], 0)).toFixed(2);

  return (
    <>
      <PeriodNav range={range} mode={view.mode} offset={view.offset} onChange={(mode, offset) => setView({ mode, offset })}>
        <button className="mode-btn" type="button" onClick={() => setEditing({})}>
          + Add punch
        </button>
        <button
          className="mode-btn"
          type="button"
          disabled={!people.length}
          onClick={() => saveFile(`hours-${range.start}-to-${range.end}.csv`, `\ufeff${toCsv(reportRows(people))}`, 'text/csv')}
        >
          Excel file
        </button>
      </PeriodNav>

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      {!ready && !error && <div className="loading">Loading…</div>}
      {ready && !people.length && <div className="empty-msg">No punches or time off recorded in this range.</div>}

      {people.length > 0 && (
        <div className="stats-row">
          <Stat value={people.length} label="Employees" />
          <Stat value={sum('total')} label="Hours Worked" />
          <Stat value={sum('ptoHours')} label="PTO Hours" />
          <Stat value={sum('sickHours')} label="Sick Hours" />
          <Stat value={employees.filter((e) => e.openPunchId).length} label="Clocked In Now" />
          <Stat value={people.reduce((n, p) => n + p.report.editedCount, 0)} label="Edited Punches" />
        </div>
      )}

      {people.map(({ employee, report }) => {
        const pto = balanceOf(employee.balances, 'PTO');
        const sick = balanceOf(employee.balances, 'SICK');
        return (
          <div className="emp-card" key={employee.id}>
            <div className="emp-head">
              <div className="emp-name">
                {employee.name}
                {employee.openPunchId && <span className="open-badge">clocked in</span>}
                {report.editedCount > 0 && <span className="open-badge edited">{report.editedCount} edited</span>}
              </div>
              <div className="emp-total">
                {report.total.toFixed(2)}
                <span className="unit">hrs worked</span>
              </div>
            </div>
            <div className="totals">
              <Total value={report.ptoHours} label="PTO hrs" />
              <Total value={report.sickHours} label="Sick hrs" />
            </div>
            <div className="bal-line">
              Balance left · PTO <strong>{dayWord(pto.remaining)}</strong> of {pto.granted} · Sick{' '}
              <strong>{dayWord(sick.remaining)}</strong> of {sick.granted}
            </div>
            <SessionTable
              sessions={report.sessions}
              showNotes
              action={(s) => (
                <button className="link-btn blue" type="button" onClick={() => setEditing({ employee, punch: s })}>
                  Edit
                </button>
              )}
            />
            <LeaveTable
              leave={report.leave}
              action={(l) => (
                <button className="link-btn" type="button" onClick={() => removeLeave(employee, l)}>
                  Remove
                </button>
              )}
            />
            {report.alsoWorkedDays > 0 && (
              <div className="dbl-flag">
                ⚠ {dayWord(report.alsoWorkedDays)} {report.alsoWorkedDays === 1 ? 'was' : 'were'} booked off and also
                punched - those dates are paid twice.
              </div>
            )}
          </div>
        );
      })}

      {editing && (
        <PunchEditor
          admin={admin}
          employees={employees}
          employee={editing.employee}
          punch={editing.punch}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            changed();
          }}
        />
      )}
    </>
  );
}
