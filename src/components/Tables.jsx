export function Total({ value, label }) {
  return (
    <div className="tot">
      <div className={`tot-num ${value ? '' : 'zero'}`}>{value.toFixed(2)}</div>
      <div className="tot-label">{label}</div>
    </div>
  );
}

export function LeavePill({ type }) {
  return <span className={`pill ${type === 'PTO' ? 'pto' : 'sick'}`}>{type}</span>;
}

export function SessionTable({ sessions, showNotes, action }) {
  if (!sessions.length) return null;
  const notes = showNotes && sessions.some((s) => s.note);
  return (
    <>
      <div className="sess-title">Punch Times</div>
      <div className="table-wrap">
        <table className={notes ? 'has-note' : ''}>
          <thead>
            <tr>
              <th>Date</th>
              <th>Clock In</th>
              <th>Clock Out</th>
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
                  {s.out || <span className="open-badge">still in</span>}
                  {s.edited && <span className="open-badge edited">edited</span>}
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

export function LeaveTable({ leave, action, title = 'Time Off' }) {
  if (!leave.length) return null;
  return (
    <>
      {title && <div className="sess-title">{title}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Hours</th>
              {action && <th className="no-print" aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {leave.map((l) => (
              <tr key={l.id}>
                <td>{l.date}</td>
                <td>
                  <LeavePill type={l.type} />
                  {l.alsoWorked && <span className="pill warn">also worked</span>}
                </td>
                <td>{l.hours.toFixed(2)}</td>
                {action && <td className="no-print">{action(l)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
