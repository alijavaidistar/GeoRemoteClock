import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteLeaveDay } from '../../data/admin.js';
import { readRange } from '../../data/range.js';
import { db } from '../../firebase.js';
import { reportRows, saveFile, toCsv } from '../../lib/download.js';
import { balanceOf, dayWord, LEAVE_LABEL, usesBalance } from '../../lib/leave.js';
import { keepFor, rangeKey, withPerson } from '../../lib/range.js';
import { buildReport } from '../../lib/report.js';
import { officeDate, rangeFor, round2 } from '../../lib/time.js';
import PeriodNav from '../PeriodNav.jsx';
import { LeaveTable, SessionTable, Total } from '../Tables.jsx';
import PunchEditor from './PunchEditor.jsx';

function Stat({ value, label }) {
  return (
    <div className="stat">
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

export default function ReportsTab({ admin, employees, refresh, memory }) {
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
      const { punches, leave } = await memory.load(rangeKey(span), keepFor(span, today), () => readRange(db, span));
      if (turn !== latest.current) return;
      setData({ ...span, punches: groupById(punches), leave: groupById(leave) });
      setError('');
    } catch {
      if (turn === latest.current) setError('Could not load the report. Check your internet and try again.');
    }
  }, [memory, today, range.start, range.end]);

  useEffect(() => {
    load();
  }, [load]);

  function changed(employeeId) {
    memory.change(rangeKey(range), async (all) =>
      withPerson(all, employeeId, await readRange(db, { ...range, employeeId }))
    );
    load();
    refresh(employeeId);
  }

  async function removeLeave(employee, day) {
    if (!window.confirm(`Remove ${LEAVE_LABEL[day.type]} on ${day.date} for ${employee.name}?${usesBalance(day.type) ? ' The day goes back to their balance.' : ''}`)) return;
    try {
      await deleteLeaveDay(db, admin, employee, day);
    } catch {
      window.alert('Could not remove that day. Please try again.');
    }
    changed(employee.id);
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
        <button
          className="btn"
          type="button"
          disabled={!people.length}
          onClick={() => saveFile(`hours-${range.start}-to-${range.end}.csv`, `\ufeff${toCsv(reportRows(people))}`, 'text/csv')}
        >
          Download for Excel
        </button>
      </PeriodNav>

      {error && (
        <div className="notice bad" role="alert">
          {error}
        </div>
      )}
      {!ready && !error && <div className="empty">Loading…</div>}
      {ready && !people.length && <div className="empty">No punches or time off recorded in this range.</div>}

      {people.length > 0 && (
        <div className="stats-row">
          <Stat value={people.length} label="Employees" />
          <Stat value={sum('total')} label="Hours worked" />
          <Stat value={sum('ptoHours')} label="PTO hours" />
          <Stat value={sum('sickHours')} label="Sick hours" />
          <Stat value={Number(sum('unpaidDays'))} label="Unpaid days" />
          <Stat value={Number(sum('travelDays'))} label="Travel days" />
          <Stat value={employees.filter((e) => e.openPunchId).length} label="Clocked in now" />
          <Stat value={people.reduce((n, p) => n + p.report.editedCount, 0)} label="Edited punches" />
        </div>
      )}

      {people.map(({ employee, report }) => {
        const pto = balanceOf(employee.balances, 'PTO');
        const sick = balanceOf(employee.balances, 'SICK');
        return (
          <div className="card" key={employee.id}>
            <div className="card-head">
              <h3>
                {employee.name}
                {employee.openPunchId && <span className="tag on">clocked in</span>}
                {report.editedCount > 0 && <span className="tag warn">{report.editedCount} edited</span>}
              </h3>
              <p className="hours">
                {report.total.toFixed(2)} <small>hrs worked</small>
              </p>
            </div>
            <div className="totals">
              <Total value={report.ptoHours} label="PTO hrs" />
              <Total value={report.sickHours} label="Sick hrs" />
              {report.unpaidDays > 0 && <Total value={report.unpaidDays} label="Unpaid days" digits={1} />}
              {report.travelDays > 0 && <Total value={report.travelDays} label="Travel days" digits={1} />}
            </div>
            <div className="muted">
              Balance left · PTO <strong>{dayWord(pto.remaining)}</strong> of {pto.granted} · Sick{' '}
              <strong>{dayWord(sick.remaining)}</strong> of {sick.granted}
            </div>
            <SessionTable
              sessions={report.sessions}
              showNotes
              action={(s) => (
                <button className="link" type="button" onClick={() => setEditing({ employee, punch: s })}>
                  Edit
                </button>
              )}
            />
            <LeaveTable
              leave={report.leave}
              action={(l) => (
                <button className="link danger" type="button" onClick={() => removeLeave(employee, l)}>
                  Remove
                </button>
              )}
            />
            {report.alsoWorkedDays > 0 && (
              <div className="notice warn">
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
          employee={editing.employee}
          punch={editing.punch}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            changed(editing.employee.id);
          }}
        />
      )}
    </>
  );
}
