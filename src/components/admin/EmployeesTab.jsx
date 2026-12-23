import { useCallback, useEffect, useState } from 'react';
import {
  addAdmin, addEmployee, cleanEmail, exportAll, isCompanyEmail, listAdmins, removeAdmin, resetPin, updateEmployee
} from '../../data/admin.js';
import { COMPANY_DOMAIN } from '../../config.js';
import { db } from '../../firebase.js';
import { saveFile } from '../../lib/download.js';
import { balanceOf } from '../../lib/leave.js';
import { officeDate } from '../../lib/time.js';
import Modal, { Result } from '../Modal.jsx';

const BALANCES = [
  ['ptoGranted', 'PTO days given'],
  ['ptoUsed', 'PTO days used'],
  ['sickGranted', 'Sick days given'],
  ['sickUsed', 'Sick days used']
];

function EmployeeEditor({ admin, employee, onClose, onSaved }) {
  const [name, setName] = useState(employee?.name || '');
  const [email, setEmail] = useState(employee?.email || '');
  const [active, setActive] = useState(employee ? employee.active : true);
  const [balances, setBalances] = useState(() =>
    Object.fromEntries(BALANCES.map(([key]) => [key, String(employee?.balances[key] ?? 0)]))
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    const address = cleanEmail(email);
    const numbers = Object.fromEntries(BALANCES.map(([key]) => [key, Number(balances[key])]));
    if (!name.trim()) return setError('Enter a name.');
    if (!isCompanyEmail(address)) return setError(`Use their @${COMPANY_DOMAIN} email.`);
    if (Object.values(numbers).some((n) => !Number.isFinite(n) || n < 0 || n > 366)) {
      return setError('Days have to be numbers from 0 to 366.');
    }
    setBusy(true);
    setError('');
    try {
      const after = { name: name.trim(), email: address, active, balances: numbers };
      const added = employee ? null : await addEmployee(db, admin, after);
      if (employee) await updateEmployee(db, admin, employee, after);
      return onSaved(added && { name: after.name, pin: added.pin });
    } catch (err) {
      setBusy(false);
      return setError(err.code ? 'Could not save that. Please try again.' : err.message);
    }
  }

  return (
    <Modal title="Employee" onClose={onClose} busy={busy}>
      <form onSubmit={save}>
        <h2>{employee ? 'Edit employee' : 'Add employee'}</h2>
        <label className="field">
          <span className="field-label">Name</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Google email</span>
          <input type="email" value={email} placeholder={`name@${COMPANY_DOMAIN}`} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <div className="field-grid">
          {BALANCES.map(([key, label]) => (
            <label className="field" key={key}>
              <span className="field-label">{label}</span>
              <input
                type="number"
                min="0"
                step="0.5"
                value={balances[key]}
                onChange={(e) => setBalances({ ...balances, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        {employee && (
          <label className="check">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Active (can sign in and punch)
          </label>
        )}
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button className="btn-primary" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button className="btn-cancel" type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Admins({ admin }) {
  const [admins, setAdmins] = useState([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(
    () => listAdmins(db).then(setAdmins).catch(() => setError('Could not load the admin list.')),
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  async function add(e) {
    e.preventDefault();
    const address = cleanEmail(email);
    if (!isCompanyEmail(address)) return setError(`Use their @${COMPANY_DOMAIN} email.`);
    setError('');
    try {
      await addAdmin(db, admin, address, name.trim());
      setEmail('');
      setName('');
    } catch {
      setError('Could not add that admin. Please try again.');
    }
    return load();
  }

  async function remove(target) {
    if (!window.confirm(`Remove admin access for ${target.email}?`)) return;
    try {
      await removeAdmin(db, admin, target.email);
    } catch {
      setError('Could not remove that admin. Please try again.');
    }
    load();
  }

  return (
    <div className="emp-card">
      <div className="emp-name">Admins</div>
      <p className="bal-line">Admins can see and change everything, so keep this list short.</p>
      <ul className="admin-list">
        {admins.map((a) => (
          <li key={a.email}>
            <span>
              {a.name && <strong>{a.name} </strong>}
              {a.email}
            </span>
            {a.email === admin ? (
              <span className="zero">you</span>
            ) : (
              <button className="link-btn" type="button" onClick={() => remove(a)}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <form className="inline-form" onSubmit={add}>
        <input aria-label="Admin name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label="Admin email" placeholder={`name@${COMPANY_DOMAIN}`} value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="mode-btn" type="submit">
          Add admin
        </button>
      </form>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

export default function EmployeesTab({ admin, employees, refresh }) {
  const [editing, setEditing] = useState(null);
  const [shownPin, setShownPin] = useState(null);
  const [error, setError] = useState('');

  async function newPin(employee) {
    if (!window.confirm(`Give ${employee.name} a new PIN? The old one stops working right away.`)) return;
    try {
      setShownPin({ name: employee.name, pin: await resetPin(db, admin, employee) });
      setError('');
    } catch {
      setError('Could not reset that PIN. Please try again.');
    }
  }

  async function backup() {
    try {
      const data = await exportAll(db);
      saveFile(`geometris-clock-backup-${officeDate(Date.now())}.json`, JSON.stringify(data, null, 2), 'application/json');
      setError('');
    } catch {
      setError('Could not create the backup. Please try again.');
    }
  }

  return (
    <>
      <div className="controls">
        <div className="period-label left">{employees.length} employees</div>
        <div className="controls-right">
          <button className="mode-btn" type="button" onClick={backup}>
            Download backup
          </button>
          <button className="print-btn" type="button" onClick={() => setEditing({})}>
            + Add employee
          </button>
        </div>
      </div>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      <div className="table-wrap">
        <table className="list">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>PTO left</th>
              <th>Sick left</th>
              <th>Status</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => {
              const pto = balanceOf(e.balances, 'PTO');
              const sick = balanceOf(e.balances, 'SICK');
              return (
                <tr key={e.id} className={e.active ? '' : 'inactive'}>
                  <td>{e.name}</td>
                  <td>{e.email}</td>
                  <td>
                    {pto.remaining} of {pto.granted}
                  </td>
                  <td>
                    {sick.remaining} of {sick.granted}
                  </td>
                  <td>{e.active ? e.openPunchId ? <span className="open-badge">clocked in</span> : 'Active' : 'Not active'}</td>
                  <td className="row-actions">
                    <button className="link-btn blue" type="button" onClick={() => setEditing({ employee: e })}>
                      Edit
                    </button>
                    <button className="link-btn blue" type="button" onClick={() => newPin(e)}>
                      New PIN
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!employees.length && <div className="empty-msg">No employees yet. Add the first one.</div>}

      <Admins admin={admin} />

      {editing && (
        <EmployeeEditor
          admin={admin}
          employee={editing.employee}
          onClose={() => setEditing(null)}
          onSaved={(added) => {
            setEditing(null);
            if (added) setShownPin(added);
            refresh();
          }}
        />
      )}
      {shownPin && (
        <Modal title="PIN" onClose={() => setShownPin(null)}>
          <Result title={`PIN for ${shownPin.name}`}>
            <span className="pin-shown">{shownPin.pin}</span>
            Write it down and give it to them now. It cannot be shown again.
          </Result>
        </Modal>
      )}
    </>
  );
}
