import { useCallback, useEffect, useRef, useState } from 'react';
import LeaveRequest from '../components/LeaveRequest.jsx';
import PeriodNav from '../components/PeriodNav.jsx';
import PunchPanel from '../components/PunchPanel.jsx';
import Shell from '../components/Shell.jsx';
import { LeaveTable, SessionTable, Total } from '../components/Tables.jsx';
import { cancelLeave, getBalances, listLeave } from '../data/leave.js';
import { getOpenPunch, listPunches } from '../data/punches.js';
import { db } from '../firebase.js';
import { balanceOf, leaveHours } from '../lib/leave.js';
import { buildReport } from '../lib/report.js';
import { officeDate, rangeFor, shortDate } from '../lib/time.js';

function Balance({ label, balance }) {
  const share = balance.granted > 0 ? Math.max(0, Math.min(1, balance.remaining / balance.granted)) : 0;
  return (
    <div className="balance">
      <p className="balance-label">{label}</p>
      <p className="balance-num">
        {balance.remaining} <small>{balance.remaining === 1 ? 'day left' : 'days left'}</small>
      </p>
      <div className="meter" aria-hidden="true">
        <span style={{ width: `${share * 100}%` }} />
      </div>
      <p className="muted">
        {balance.used} of {balance.granted} days used
      </p>
    </div>
  );
}

function StaffClock({ session }) {
  const { employee, email } = session.profile;
  const today = officeDate(Date.now());
  const [view, setView] = useState({ mode: 'period', offset: 0 });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [cancelling, setCancelling] = useState('');
  const latest = useRef(0);

  const range = rangeFor(today, view.mode, view.offset);
  const { start: periodStart, end: periodEnd } = rangeFor(today);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const own = { employeeId: employee.id };
      const [open, balances, punches, leave, booked, periodPunches] = await Promise.all([
        getOpenPunch(db, employee.id),
        getBalances(db, employee.id),
        listPunches(db, { ...own, start: range.start, end: range.end }),
        listLeave(db, { ...own, start: range.start, end: range.end }),
        listLeave(db, { ...own, start: periodStart }),
        listPunches(db, { ...own, start: periodStart, end: periodEnd })
      ]);
      if (turn !== latest.current) return;
      setData({
        open,
        balances,
        booked,
        period: buildReport(periodPunches, []),
        report: buildReport(punches, leave),
        start: range.start,
        end: range.end
      });
      setError('');
    } catch (err) {
      if (turn !== latest.current) return;
      setError(
        err.code === 'permission-denied'
          ? 'Your access has changed. Sign out and sign in again, or ask an admin.'
          : 'Could not load your hours. Check your internet and try again.'
      );
    }
  }, [employee.id, range.start, range.end, periodStart, periodEnd]);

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

  if (!data) return <p className="empty">{error || 'Loading…'}</p>;

  const { report } = data;
  const ready = data.start === range.start && data.end === range.end;
  const later = data.booked.filter((l) => l.date > periodEnd);
  const cancelButton = (l) =>
    l.date >= today ? (
      <button className="link danger" type="button" disabled={cancelling === l.id} onClick={() => cancel(l)}>
        Cancel
      </button>
    ) : (
      ''
    );

  return (
    <>
      <PunchPanel employee={employee} open={data.open} period={data.period} onChanged={load} />

      <section className="block">
        <div className="block-head">
          <h2>Time off</h2>
          <button className="btn primary" type="button" onClick={() => setRequesting(true)}>
            Request time off or travel
          </button>
        </div>
        <div className="balances">
          <Balance label="PTO" balance={balanceOf(data.balances, 'PTO')} />
          <Balance label="Sick leave" balance={balanceOf(data.balances, 'SICK')} />
        </div>
        {later.length > 0 && (
          <div className="card">
            <h3>Booked for later</h3>
            <LeaveTable leave={later.map((l) => ({ ...l, hours: leaveHours(l.type, l.days) }))} action={cancelButton} title="" />
          </div>
        )}
      </section>

      <section className="block">
        <div className="block-head">
          <h2>My hours</h2>
        </div>
        <PeriodNav
          range={range}
          mode={view.mode}
          offset={view.offset}
          onChange={(mode, offset) => setView({ mode, offset })}
        />
        {error && <div className="notice bad">{error}</div>}
        {ready ? (
          <div className="card">
            <div className="card-head">
              <h3>{employee.name}</h3>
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
            <SessionTable sessions={report.sessions} />
            <LeaveTable leave={report.leave} action={cancelButton} />
            {!report.sessions.length && !report.leave.length && (
              <p className="empty">No punches or time off in this range.</p>
            )}
          </div>
        ) : (
          <p className="empty">Loading…</p>
        )}
      </section>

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

export default function StaffPage({ session }) {
  return (
    <Shell session={session} links={session.profile.isAdmin ? [{ to: '/admin', label: 'Admin' }] : []}>
      <StaffClock session={session} />
    </Shell>
  );
}
