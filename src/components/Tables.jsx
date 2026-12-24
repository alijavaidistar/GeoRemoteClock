import { gapText, groupByDay } from '../lib/days.js';
import { dayWord, LEAVE_TAG, usesBalance } from '../lib/leave.js';

export function Total({ value, label, digits = 2 }) {
  return (
    <div className="tot">
      <div className={`tot-num ${value ? '' : 'zero'}`}>{value.toFixed(digits)}</div>
      <div className="tot-label">{label}</div>
    </div>
  );
}

export function LeavePill({ type }) {
  return <span className={`tag ${type.toLowerCase()}`}>{LEAVE_TAG[type]}</span>;
}

function Gap({ gap }) {
  if (gap.kind === 'none') return <span className="zero">-</span>;
  if (gap.kind === 'off') return <span className="zero">off {gapText(gap.minutes)}</span>;
  return gapText(gap.minutes);
}

function Out({ session }) {
  return (
    <>
      {session.out || <span className="tag on">still in</span>}
      {session.edited && <span className="tag warn">edited</span>}
    </>
  );
}

function hoursText(hours) {
  return hours === null ? <span className="zero">-</span> : hours.toFixed(2);
}

function DayRows({ day, notes, action }) {
  const several = day.sessions.length > 1;
  return (
    <tbody className={several ? 'day several' : 'day'}>
      {several && (
        <tr className="day-total">
          <th scope="rowgroup">{day.date}</th>
          <td>{day.in}</td>
          <td>{day.out || <span className="tag on">still in</span>}</td>
          <td>{day.breakMinutes ? gapText(day.breakMinutes) : <span className="zero">-</span>}</td>
          <td>{day.hours.toFixed(2)}</td>
          {notes && <td />}
          {action && <td className="no-print" />}
        </tr>
      )}
      {day.sessions.map((s, i) => (
        <tr key={s.id} className={several ? 'punch-line' : ''}>
          <td>{several ? `Punch ${i + 1}` : day.date}</td>
          <td>{s.in}</td>
          <td>
            <Out session={s} />
          </td>
          <td>
            <Gap gap={s.gap} />
          </td>
          <td>{hoursText(s.hours)}</td>
          {notes && <td className="note-cell">{s.note}</td>}
          {action && <td className="no-print">{action(s)}</td>}
        </tr>
      ))}
    </tbody>
  );
}

export function SessionTable({ sessions, showNotes, action }) {
  if (!sessions.length) return null;
  const notes = showNotes && sessions.some((s) => s.note);
  return (
    <>
      <div className="table-title">
        Punch times <span className="table-note">Houston time</span>
      </div>
      <div className="table-wrap">
        <table className="punches">
          <thead>
            <tr>
              <th>Date</th>
              <th>Clock in</th>
              <th>Clock out</th>
              <th>Break</th>
              <th>Hours</th>
              {notes && <th>Note</th>}
              {action && <th className="no-print" aria-label="Actions" />}
            </tr>
          </thead>
          {groupByDay(sessions).map((day) => (
            <DayRows key={day.date} day={day} notes={notes} action={action} />
          ))}
        </table>
      </div>
    </>
  );
}

export function LeaveTable({ leave, action, title = 'Days off and travel' }) {
  if (!leave.length) return null;
  return (
    <>
      {title && <div className="table-title">{title}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Length</th>
              {action && <th className="no-print" aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {leave.map((l) => (
              <tr key={l.id}>
                <td>{l.date}</td>
                <td>
                  <LeavePill type={l.type} />
                  {l.alsoWorked && <span className="tag warn">also worked</span>}
                </td>
                <td>{usesBalance(l.type) ? `${l.hours.toFixed(2)} hrs` : dayWord(l.days)}</td>
                {action && <td className="no-print">{action(l)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
