import { useMemo, useState } from 'react';
import { OFFICE_TZ } from '../config.js';
import { checkForgotOut, forgotNote, pickedOutMs, shiftHours } from '../lib/punch.js';
import { DAY, formatIn, offsetMin, SHORT_DAY, TIME, zoneName, zoneOptions } from '../lib/time.js';

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

export default function ForgotClockOut({ inMs, deviceTz, busy, onSave, onCancel }) {
  const [tz, setTz] = useState(deviceTz);
  const [hour, setHour] = useState('05');
  const [minute, setMinute] = useState('00');
  const [ampm, setAmpm] = useState('PM');

  const zones = useMemo(() => zoneOptions(inMs, deviceTz), [inMs, deviceTz]);
  const labelOf = (zone) => zones.find((z) => z.tz === zone)?.label || zone;
  const remote = offsetMin(inMs, tz) !== offsetMin(inMs, OFFICE_TZ);
  const outMs = pickedOutMs(inMs, tz, hour, minute, ampm);
  const problem = checkForgotOut(inMs, outMs, Date.now());

  const saved = `${formatIn(outMs, OFFICE_TZ, TIME)} ${zoneName(outMs, OFFICE_TZ)}, ${formatIn(outMs, OFFICE_TZ, SHORT_DAY)}`;
  const hours = shiftHours(inMs, outMs);
  const preview = remote
    ? `Your ${formatIn(outMs, tz, TIME)} ${zoneName(outMs, tz)} on ${formatIn(outMs, tz, SHORT_DAY)} will be saved as ${saved} (Houston time). Shift: ${hours} hrs.`
    : `Saved as ${saved}. Shift: ${hours} hrs.`;

  return (
    <div className="missed-out">
      <h2>You didn’t clock out</h2>
      <p className="modal-subtitle">
        No clock-out was recorded for the shift you started{' '}
        <strong>
          {formatIn(inMs, tz, DAY)} at {formatIn(inMs, tz, TIME)} ({zoneName(inMs, tz)})
        </strong>
        . What time did you leave?
      </p>

      <label className="field-label" htmlFor="forgotTz">
        Your time zone
      </label>
      <select id="forgotTz" className="tz-select" value={tz} onChange={(e) => setTz(e.target.value)}>
        <optgroup label="Suggested">
          <option value={deviceTz}>{labelOf(deviceTz)}</option>
          {deviceTz !== OFFICE_TZ && <option value={OFFICE_TZ}>{labelOf(OFFICE_TZ)}</option>}
        </optgroup>
        <optgroup label="All time zones">
          {zones
            .filter((z) => z.tz !== deviceTz && z.tz !== OFFICE_TZ)
            .map((z) => (
              <option key={z.tz} value={z.tz}>
                {z.label}
              </option>
            ))}
        </optgroup>
      </select>
      <div className={`tz-hint ${tz === deviceTz ? '' : 'changed'}`}>
        {tz === deviceTz
          ? 'Detected automatically from your device.'
          : `Changed by you. Your device says ${zoneName(inMs, deviceTz)}.`}
      </div>

      <div className="time-row">
        <select aria-label="Hour" value={hour} onChange={(e) => setHour(e.target.value)}>
          {HOURS.map((h) => (
            <option key={h}>{h}</option>
          ))}
        </select>
        <span className="time-colon">:</span>
        <select aria-label="Minute" value={minute} onChange={(e) => setMinute(e.target.value)}>
          {MINUTES.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select aria-label="AM or PM" value={ampm} onChange={(e) => setAmpm(e.target.value)}>
          <option>AM</option>
          <option>PM</option>
        </select>
      </div>

      <div className={`missed-preview ${problem ? 'bad' : ''}`} aria-live="polite">
        {problem || preview}
      </div>
      <div className="missed-note">
        Saved to your timesheet marked <strong>Edited - forgot clock out</strong>. If it is wrong, an admin can correct
        it.
      </div>

      <div className="modal-actions">
        <button
          className="btn-primary"
          type="button"
          disabled={busy || Boolean(problem)}
          onClick={() => onSave(outMs, forgotNote(outMs, Date.now(), tz, deviceTz))}
        >
          {busy ? 'Saving…' : 'Save & Clock In'}
        </button>
        <button className="btn-cancel" type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
