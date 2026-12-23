import { useCallback, useEffect, useRef, useState } from 'react';
import LeaveRequest from '../components/LeaveRequest.jsx';
import PeriodNav from '../components/PeriodNav.jsx';
import PunchPanel from '../components/PunchPanel.jsx';
import { LeaveTable, SessionTable, Total } from '../components/Tables.jsx';
import { cancelLeave, getBalances, listLeave } from '../data/leave.js';
import { getOpenPunch, listPunches } from '../data/punches.js';
import { db } from '../firebase.js';
import { balanceOf } from '../lib/leave.js';
import { buildReport } from '../lib/report.js';
import { officeDate, rangeFor, shortDate } from '../lib/time.js';

function BalanceBox({ kind, label, balance }) {
  return (
    <div className={`bal-box ${kind}`}>
      <div className="bal-label">{label} remaining</div>
      <div className="bal-num">
        {balance.remaining}
        <span className="unit">{balance.remaining === 1 ? 'day' : 'days'}</span>
      </div>
      <div className="bal-sub">
        {balance.used} of {balance.granted} days used
      </div>
    </div>
  );
}

export default function StaffPage({ session, onLocked }) {
  const { employee, email } = session.profile;
  const today = officeDate(Date.now());
  const [view, setView] = useState({ mode: 'period', offset: 0 });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [cancelling, setCancelling] = useState('');
  const latest = useRef(0);

  const range = rangeFor(today, view.mode, view.offset);
  const current = rangeFor(today).start;

  const load = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const own = { employeeId: employee.id };
      const [open, balances, punches, leave, booked] = await Promise.all([
        getOpenPunch(db, employee.id),
        getBalances(db, employee.id),
        listPunches(db, { ...own, start: range.start, end: range.end }),
        listLeave(db, { ...own, start: range.start, end: range.end }),
        listLeave(db, { ...own, start: current })
      ]);
      if (turn !== latest.current) return;
      setData({ open, balances, booked, report: buildReport(punches, leave), start: range.start, end: range.end });
      setError('');
    } catch (err) {
      if (turn !== latest.current) return;
      if (err.code === 'permission-denied') onLocked();
      else setError('Could not load your hours. Check your internet and try again.');
    }
  }, [employee.id, range.start, range.end, current, onLocked]);

  useEffect(() => {
    load();
  }, [load]);

  async function cancel(day) {
    if (!window.confirm(`Cancel the time off booked for ${shortDate(day.date)}?`)) return;
    setCancelling(day.id);
    try {
      await cancelLeave(db, employee.id, day.id);
    } catch {
      window.alert('Could not cancel that day. If it has already passed, ask an admin to change it.');
    }
    setCancelling('');
    load();
  }

  if (!data) return <div className="loading">{error || 'Loading…'}</div>;

  const { report } = data;
  const ready = data.start === range.start && data.end === range.end;
  const later = data.booked.filter((l) => l.date > rangeFor(today).end);
  const cancelButton = (l) =>
    l.date >= today ? (
      <button className="link-btn" type="button" disabled={cancelling === l.id} onClick={() => cancel(l)}>
        Cancel
      </button>
    ) : (
      <span className="zero">-</span>
    );

  return (
    <>
      <PunchPanel employee={employee} open={data.open} onChanged={load} />

      <div className="leave-bar">
        <BalanceBox kind="pto" label="PTO" balance={balanceOf(data.balances, 'PTO')} />
        <BalanceBox kind="sick" label="Sick" balance={balanceOf(data.balances, 'SICK')} />
        <button className="request-btn" type="button" onClick={() => setRequesting(true)}>
          + Request Time Off
        </button>
      </div>

      <PeriodNav range={range} mode={view.mode} offset={view.offset} onChange={(mode, offset) => setView({ mode, offset })} />

      {error && <div className="form-error">{error}</div>}

      {ready ? (
        <div className="emp-card">
          <div className="emp-head">
            <div className="emp-name">
              {employee.name}
              {data.open && <span className="open-badge">clocked in</span>}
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
          <SessionTable sessions={report.sessions} />
          <LeaveTable leave={report.leave} action={cancelButton} />
          {!report.sessions.length && !report.leave.length && (
            <div className="empty-msg">No punches or time off in this range.</div>
          )}
        </div>
      ) : (
        <div className="loading">Loading…</div>
      )}

      {later.length > 0 && (
        <div className="emp-card">
          <div className="emp-name">Booked for later</div>
          <LeaveTable leave={later.map((l) => ({ ...l, hours: l.days * 8 }))} action={cancelButton} title="" />
        </div>
      )}

      {requesting && (
        <LeaveRequest
          employeeId={employee.id}
          email={email}
          today={today}
          balances={data.balances}
          booked={data.booked}
          onClose={() => setRequesting(false)}
          onChanged={load}
        />
      )}
    </>
  );
}
