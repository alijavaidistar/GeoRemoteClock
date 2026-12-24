import { useCallback, useEffect, useState } from 'react';
import { OFFICE_TZ } from '../config.js';
import { clockIn, clockOut, closeForgotten, listPunches } from '../data/punches.js';
import { db } from '../firebase.js';
import { nextPunch, shiftHours } from '../lib/punch.js';
import { buildReport, workedOnDate } from '../lib/report.js';
import {
  clockText, DAY, deviceZone, formatIn, officeDate, round2, SHORT_DAY, zoneCity, zoneName, zoneWorks
} from '../lib/time.js';
import { useNow } from '../useNow.js';
import { Swoosh } from './Brand.jsx';
import ForgotClockOut from './ForgotClockOut.jsx';
import Modal, { Result } from './Modal.jsx';

const CLOCK = { hour: 'numeric', minute: '2-digit', hour12: true };

function elapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  return [`${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}`, pad(total % 60)];
}

function LiveClock({ label, now, tz }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {formatIn(now, tz, CLOCK)} <small>{formatIn(now, tz, SHORT_DAY)}</small>
      </dd>
    </div>
  );
}

export default function PunchPanel({ employee, open, period, onChanged }) {
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const close = useCallback(() => setDialog(null), []);

  useEffect(() => {
    if (!dialog?.closeAfter) return undefined;
    const timer = setTimeout(close, dialog.closeAfter);
    return () => clearTimeout(timer);
  }, [dialog, close]);

  async function run(work) {
    setBusy(true);
    try {
      setDialog(await work());
    } catch (err) {
      setDialog({
        kind: 'error',
        title: 'Punch not saved',
        text:
          err.code === 'permission-denied'
            ? 'Your shift may have changed in another window. Please check and try again.'
            : 'Could not reach the server. Check your internet and try again.'
      });
    }
    await onChanged();
    setBusy(false);
  }

  const device = deviceZone();
  const zone = zoneWorks(device) ? device : OFFICE_TZ;

  const goIn = () =>
    run(async () => {
      const punch = await clockIn(db, employee.id);
      return { kind: 'success', title: 'Clocked in', text: `${employee.name} at ${clockText(punch.inMs, zone)}`, closeAfter: 4000 };
    });

  const goOut = () =>
    run(async () => {
      const punch = await clockOut(db, employee.id, open.id);
      const date = officeDate(punch.inMs);
      const day = await listPunches(db, { employeeId: employee.id, start: date, end: date });
      return {
        kind: 'success',
        title: 'Clocked out',
        text: `${employee.name} at ${clockText(punch.outMs, zone)}. This shift: ${shiftHours(punch.inMs, punch.outMs)} hrs. Day total: ${buildReport(day, []).total} hrs.`,
        closeAfter: 5000
      };
    });

  const saveForgotten = (outMs, note) =>
    run(async () => {
      const { fixed, opened } = await closeForgotten(db, employee.id, open.id, outMs, note);
      return {
        kind: 'success',
        title: 'Fixed and clocked in',
        text: `Your shift from ${formatIn(fixed.inMs, zone, DAY)} was closed at ${clockText(fixed.outMs, zone)}. That is ${shiftHours(fixed.inMs, fixed.outMs)} hrs. Your new shift started at ${clockText(opened.inMs, zone)}.`,
        closeAfter: 7000
      };
    });

  function punch() {
    const next = nextPunch(open?.inMs, Date.now());
    if (next === 'in') goIn();
    else if (next === 'out') goOut();
    else setDialog({ kind: next });
  }

  const since = open && `${formatIn(open.inMs, zone, DAY)} at ${formatIn(open.inMs, zone, CLOCK)} (${zoneName(open.inMs, zone)})`;

  const today = officeDate(now);
  const next = nextPunch(open?.inMs, now);
  const forgot = next === 'forgot';
  const running = open && !forgot ? shiftHours(open.inMs, now) : 0;
  const todayHours = round2(workedOnDate(period.sessions, today) + (open && officeDate(open.inMs) === today ? running : 0));
  const periodHours = round2(period.total + running);
  const todayShifts = period.sessions.filter((s) => s.date === today);

  const look = forgot ? 'forgot' : open ? 'on' : 'off';
  const [big, small] = open && !forgot ? elapsed(now - open.inMs) : formatIn(now, zone, CLOCK).split(/\s/);
  const label = { forgot: 'Fix this shift', on: 'Punch out', off: 'Punch in' }[look];

  return (
    <section className={`punch ${look}`} aria-label="Punch clock">
      <Swoosh />
      <div className="punch-now">
        <h1 className="punch-name">
          {employee.name} {employee.jobRole && <small>{employee.jobRole}</small>}
        </h1>
        <p className="punch-state" role="status">
          {{ forgot: 'Shift still open', on: 'On the clock', off: 'Off the clock' }[look]}
        </p>
        <p className="punch-time">
          {big}
          <small>{small}</small>
        </p>
        <p className="punch-since">
          {forgot && `You clocked in ${since} and never clocked out.`}
          {look === 'on' && `Since ${formatIn(open.inMs, zone, SHORT_DAY)}, ${formatIn(open.inMs, zone, CLOCK)}`}
          {look === 'off' && formatIn(now, zone, DAY)}
        </p>
      </div>

      <button className="punch-btn" type="button" disabled={busy} onClick={punch}>
        {busy ? 'Saving…' : label}
      </button>

      <dl className="punch-clocks">
        <LiveClock label={zone === OFFICE_TZ ? 'Your time' : `Your time (${zoneCity(zone)})`} now={now} tz={zone} />
        <LiveClock label="Company time (Houston)" now={now} tz={OFFICE_TZ} />
      </dl>

      <dl className="punch-totals">
        <div>
          <dt>Today</dt>
          <dd>{todayHours.toFixed(2)} hrs</dd>
        </div>
        <div>
          <dt>This pay period</dt>
          <dd>{periodHours.toFixed(2)} hrs</dd>
        </div>
        {todayShifts.length > 0 && (
          <div>
            <dt>Today’s shifts, Houston time</dt>
            <dd className="shifts">
              {todayShifts.map((s) => (
                <span key={s.id}>
                  {s.in} – {s.out || 'now'}
                </span>
              ))}
            </dd>
          </div>
        )}
      </dl>

      {dialog?.kind === 'ask' && (
        <Modal title="Finishing this shift?" onClose={close} busy={busy}>
          <p className="lead">
            You clocked in <strong>{since}</strong>. Are you leaving now, or did you forget to clock out?
          </p>
          <div className="btn-row">
            <button className="btn primary" type="button" disabled={busy} onClick={goOut}>
              I am leaving now
            </button>
            <button className="btn" type="button" disabled={busy} onClick={() => setDialog({ kind: 'forgot' })}>
              I forgot to clock out
            </button>
          </div>
        </Modal>
      )}

      {dialog?.kind === 'forgot' && open && (
        <Modal title="You didn’t clock out" onClose={close} busy={busy}>
          <ForgotClockOut inMs={open.inMs} deviceTz={zone} busy={busy} onSave={saveForgotten} onCancel={close} />
        </Modal>
      )}

      {(dialog?.kind === 'success' || dialog?.kind === 'error') && (
        <Modal title={dialog.title} onClose={close}>
          <Result kind={dialog.kind}>{dialog.text}</Result>
        </Modal>
      )}
    </section>
  );
}
