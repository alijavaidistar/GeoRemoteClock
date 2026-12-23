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

export function SessionTable({ sessions, showNotes, action }) {
  if (!sessions.length) return null;
  const notes = showNotes && sessions.some((s) => s.note);
  return (
    <>
      <div className="table-title">Punch times</div>
      <div className="table-wrap">
        <table className={notes ? 'has-note' : ''}>
          <thead>
            <tr>
              <th>Date</th>
              <th>Clock in</th>
              <th>Clock out</th>
              <th>Hours</th>
              {notes && <th>Note</th>}
              {action && <th className="no-print" aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id} className={s.edited ? 'edited' : ''}>
                <td>{s.date}</td>
                <td>{s.in}</td>
                <td>
                  {s.out || <span className="tag on">still in</span>}
                  {s.edited && <span className="tag warn">edited</span>}
                </td>
                <td>{s.hours === null ? <span className="zero">-</span> : s.hours.toFixed(2)}</td>
                {notes && <td className="note-cell">{s.note}</td>}
                {action && <td className="no-print">{action(s)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function LeaveTable({ leave, action, title = 'Time off' }) {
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
