import { useState } from 'react';
import { addEmployee, cleanEmail, exportAll, isCompanyEmail, updateEmployee } from '../../data/admin.js';
import { ACCESS_LEVELS, COMPANY_DOMAIN, JOB_ROLES } from '../../config.js';
import { db } from '../../firebase.js';
import { saveFile } from '../../lib/download.js';
import { balanceOf } from '../../lib/leave.js';
import { officeDate } from '../../lib/time.js';
import Modal from '../Modal.jsx';

const BALANCES = [
  ['ptoGranted', 'Time off days given'],
  ['ptoUsed', 'Time off days used'],
  ['sickGranted', 'Sick days given'],
  ['sickUsed', 'Sick days used']
];

const ACCESS_HINTS = {
  employee: 'Sees only their own clock, hours and time off.',
  admin: 'Sees everyone and can change punches, time off and employees.',
  super: 'Everything an admin can do, and decides who is an admin.'
};

function EmployeeEditor({ admin, isSuper, person, onClose, onSaved }) {
  const existing = person?.registered ? person : null;
  const self = person?.email === admin;
  const [name, setName] = useState(person?.name || '');
  const [email, setEmail] = useState(person?.email || '');
  const [access, setAccess] = useState(person?.access || 'employee');
  const [jobRole, setJobRole] = useState(person?.jobRole || '');
  const [active, setActive] = useState(person ? person.active : true);
  const [balances, setBalances] = useState(() =>
    Object.fromEntries(BALANCES.map(([key]) => [key, String(person?.balances[key] ?? 0)]))
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const accessHint = self
    ? 'You cannot change your own access.'
    : `${ACCESS_HINTS[access]}${!isSuper && access === 'admin' ? ' Only the super admin can take this away again.' : ''}`;
  const levels = ACCESS_LEVELS.filter(([key]) => isSuper || key !== 'super');
  const roles = jobRole && !JOB_ROLES.includes(jobRole) ? [jobRole, ...JOB_ROLES] : JOB_ROLES;

  async function save(e) {
    e.preventDefault();
    const address = cleanEmail(email);
    const numbers = Object.fromEntries(BALANCES.map(([key]) => [key, Number(balances[key])]));
    if (!name.trim()) return setError('Enter a name.');
    if (!isCompanyEmail(address)) return setError(`Use their @${COMPANY_DOMAIN} email.`);
    if (!jobRole) return setError('Choose a job role.');
    if (Object.values(numbers).some((n) => !Number.isFinite(n) || n < 0 || n > 366)) {
      return setError('Days have to be numbers from 0 to 366.');
    }
    if (!isSuper && access === 'admin' && !window.confirm(`Make ${name.trim()} an admin? Only the super admin can take this away again.`)) {
      return undefined;
    }
    setBusy(true);
    setError('');
    try {
      const after = { name: name.trim(), email: address, access, jobRole, active, balances: numbers };
      if (existing) await updateEmployee(db, admin, existing, after);
      else await addEmployee(db, admin, after, person);
      return onSaved(existing ? `${after.name} was updated.` : `${after.name} can now sign in with ${after.email}.`);
    } catch (err) {
      setBusy(false);
      return setError(err.code ? 'Could not save that. Please try again.' : err.message);
    }
  }

  return (
    <Modal title={existing ? 'Edit employee' : 'Add employee'} onClose={onClose} busy={busy}>
      <form onSubmit={save}>
        <label className="field">
          <span className="field-label">Name</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Company email</span>
          <input
            type="email"
            value={email}
            disabled={self}
            placeholder={`name@${COMPANY_DOMAIN}`}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <div className="field-grid">
          <label className="field">
            <span className="field-label">Job role</span>
            <select value={jobRole} onChange={(e) => setJobRole(e.target.value)}>
              <option value="">Choose…</option>
              {roles.map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Access</span>
            <select value={access} disabled={self || !active} onChange={(e) => setAccess(e.target.value)}>
              {levels.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="access-hint">{accessHint}</p>
        <div className="field-grid">
          {BALANCES.filter(([key]) => existing || key.endsWith('Granted')).map(([key, label]) => (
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
        {existing && !self && (
          <label className="check">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => {
                setActive(e.target.checked);
                if (!e.target.checked) setAccess('employee');
              }}
            />
            Active (can sign in and punch)
          </label>
        )}
        {error && (
          <div className="notice bad" role="alert">
            {error}
          </div>
        )}
        <div className="btn-row">
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? 'Saving…' : existing ? 'Save' : 'Add employee'}
          </button>
          <button className="btn" type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Access({ level }) {
  if (level === 'super') return <span className="tag super">Super admin</span>;
  if (level === 'admin') return <span className="tag pto">Admin</span>;
  return 'Employee';
}

function Status({ person }) {
  if (!person.registered) return 'Not registered';
  if (!person.active) return 'Not active';
  return person.openPunchId ? <span className="tag on">clocked in</span> : 'Active';
}

export default function EmployeesTab({ admin, isSuper, people, employees, refresh }) {
  const [editing, setEditing] = useState(null);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');

  async function backup() {
    try {
      const data = await exportAll(db);
      saveFile(`geometris-clock-backup-${officeDate(Date.now())}.json`, JSON.stringify(data, null, 2), 'application/json');
      setError('');
    } catch {
      setError('Could not create the backup. Please try again.');
    }
  }

  const left = (person, type) => {
    if (!person.registered) return '';
    const { remaining, granted } = balanceOf(person.balances, type);
    return `${remaining} of ${granted}`;
  };

  return (
    <>
      <div className="block-head">
        <h2>
          {employees.length} {employees.length === 1 ? 'employee' : 'employees'}
        </h2>
        <div className="btn-group">
          <button className="btn" type="button" onClick={backup}>
            Download backup
          </button>
          <button className="btn primary" type="button" onClick={() => setEditing({})}>
            Add employee
          </button>
        </div>
      </div>
      {error && (
        <div className="notice bad" role="alert">
          {error}
        </div>
      )}
      {saved && (
        <div className="notice good" role="status">
          {saved}
        </div>
      )}

      <div className="table-wrap panel">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Job role</th>
              <th>Access</th>
              <th>Email</th>
              <th>Time off left</th>
              <th>Sick left</th>
              <th>Status</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id} className={p.active ? '' : 'inactive'}>
                <td>{p.name}</td>
                <td>{p.jobRole || <span className="zero">Not set</span>}</td>
                <td><Access level={p.access} /></td>
                <td>{p.email}</td>
                <td>{left(p, 'PTO')}</td>
                <td>{left(p, 'SICK')}</td>
                <td>
                  <Status person={p} />
                </td>
                <td className="row-actions">
                  {(isSuper || p.access === 'employee') && (
                    <button className="link" type="button" onClick={() => setEditing({ person: p })}>
                      {p.registered ? 'Edit' : 'Register'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!isSuper && <p className="muted">Only the super admin can change or switch off people who are admins.</p>}

      {editing && (
        <EmployeeEditor
          admin={admin}
          isSuper={isSuper}
          person={editing.person || null}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setSaved(message);
            refresh();
          }}
        />
      )}
    </>
  );
}
