import { useCallback, useEffect, useState } from 'react';
import { clockIn, clockOut, closeForgotten, listPunches } from '../data/punches.js';
import { db } from '../firebase.js';
import { nextPunch, shiftHours } from '../lib/punch.js';
import { buildReport } from '../lib/report.js';
import { DAY, deviceZone, formatIn, officeDate, officeTime, TIME, zoneName, zoneWorks } from '../lib/time.js';
import { OFFICE_TZ } from '../config.js';
import ForgotClockOut from './ForgotClockOut.jsx';
import Modal, { Result } from './Modal.jsx';

export default function PunchPanel({ employee, open, onChanged }) {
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
            ? 'Your shift may have changed in another window, or your PIN timed out. Please check and try again.'
            : 'Could not reach the server. Check your internet and try again.'
      });
    }
    await onChanged();
    setBusy(false);
  }

  const goIn = () =>
    run(async () => {
      const punch = await clockIn(db, employee.id);
      return { kind: 'success', title: 'Clocked In', text: `${employee.name} at ${officeTime(punch.inMs)}`, closeAfter: 4000 };
    });

  const goOut = () =>
    run(async () => {
      const punch = await clockOut(db, employee.id, open.id);
      const date = officeDate(punch.inMs);
      const day = await listPunches(db, { employeeId: employee.id, start: date, end: date });
      return {
        kind: 'success',
        title: 'Clocked Out',
        text: `${employee.name} at ${officeTime(punch.outMs)} - session ${shiftHours(punch.inMs, punch.outMs)} hrs, day total ${buildReport(day, []).total} hrs`,
        closeAfter: 5000
      };
    });

  const saveForgotten = (outMs, note) =>
    run(async () => {
      const { fixed, opened } = await closeForgotten(db, employee.id, open.id, outMs, note);
      return {
        kind: 'success',
        title: 'Fixed & Clocked In',
        text: `${formatIn(fixed.inMs, OFFICE_TZ, DAY)} closed at ${officeTime(fixed.outMs)} Houston time (${shiftHours(fixed.inMs, fixed.outMs)} hrs). ${employee.name} clocked in at ${officeTime(opened.inMs)}.`,
        closeAfter: 7000
      };
    });

  function punch() {
    const next = nextPunch(open?.inMs, Date.now());
    if (next === 'in') goIn();
    else if (next === 'out') goOut();
    else setDialog({ kind: next });
  }

  const device = deviceZone();
  const zone = zoneWorks(device) ? device : OFFICE_TZ;
  const since = open && `${formatIn(open.inMs, zone, DAY)} at ${formatIn(open.inMs, zone, TIME)} (${zoneName(open.inMs, zone)})`;

  return (
    <section className="punch-panel">
      <div className={`punch-state ${open ? 'on' : ''}`}>
        {open ? `Clocked in since ${since}` : 'You are clocked out'}
      </div>
      <button className="punch-btn" type="button" disabled={busy} onClick={punch}>
        {busy ? 'SAVING…' : open ? 'PUNCH OUT' : 'PUNCH IN'}
      </button>

      {dialog?.kind === 'ask' && (
        <Modal title="Punch" onClose={close} busy={busy}>
          <h2>Finishing this shift?</h2>
          <p className="modal-subtitle">
            You clocked in <strong>{since}</strong>. Are you leaving now, or did you forget to clock out?
          </p>
          <div className="modal-actions">
            <button className="btn-primary" type="button" disabled={busy} onClick={goOut}>
              I am leaving now
            </button>
            <button className="btn-cancel" type="button" disabled={busy} onClick={() => setDialog({ kind: 'forgot' })}>
              I forgot to clock out
            </button>
          </div>
        </Modal>
      )}

      {dialog?.kind === 'forgot' && (
        <Modal title="Punch" onClose={close} busy={busy}>
          <ForgotClockOut inMs={open.inMs} deviceTz={zone} busy={busy} onSave={saveForgotten} onCancel={close} />
        </Modal>
      )}

      {(dialog?.kind === 'success' || dialog?.kind === 'error') && (
        <Modal title="Punch" onClose={close}>
          <Result kind={dialog.kind} title={dialog.title}>
            {dialog.text}
          </Result>
        </Modal>
      )}
    </section>
  );
}
