import { shiftHours } from '../src/lib/punch.js';
import { isYmd, officeDate, officeTime, wallToMs } from '../src/lib/time.js';
import { COMPANY_DOMAIN, OFFICE_TZ } from '../src/config.js';

const HOUR_MS = 3600000;
const MINUTE_MS = 60000;

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\ufeff/, '');
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function decode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function records(text, columns) {
  const [head, ...rows] = parseCsv(text);
  const names = head.map((h) => h.trim().toLowerCase());
  const index = columns.map((c) => names.indexOf(c.toLowerCase()));
  const missing = columns.filter((c, i) => index[i] === -1);
  if (missing.length) throw new Error(`Columns not found: ${missing.join(', ')}`);
  return rows.map((row, i) => ({
    line: i + 2,
    ...Object.fromEntries(columns.map((c, k) => [c, (row[index[k]] ?? '').trim()]))
  }));
}

export function slug(name) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function clockTime(text) {
  const m = /^(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(text);
  if (!m) return null;
  return {
    hour: (Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0),
    minute: Number(m[2]),
    text: `${m[1].padStart(2, '0')}:${m[2]} ${m[3].toUpperCase()}`
  };
}

function minutesShowing(date, time) {
  const [y, m, d] = date.split('-').map(Number);
  const out = new Set();
  for (let day = 0; day <= 2; day++) {
    const base = wallToMs(y, m - 1, d + day, time.hour, time.minute, OFFICE_TZ);
    [base - HOUR_MS, base, base + HOUR_MS]
      .filter((ms) => officeTime(ms) === time.text)
      .forEach((ms) => out.add(ms));
  }
  return [...out].sort((a, b) => a - b);
}

export function findClockOut(inMs, date, time, hours) {
  for (const start of minutesShowing(date, time)) {
    const earliest = Math.max(start, inMs + 1000);
    const latest = start + MINUTE_MS - 1;
    if (earliest > latest) continue;
    const ideal = Math.min(latest, Math.max(earliest, Math.round(inMs + hours * HOUR_MS)));
    for (const ms of [start, earliest, ideal]) {
      if (ms > inMs && ms <= latest && shiftHours(inMs, ms) === hours) return ms;
    }
  }
  return 0;
}

const number = (text) => (text === '' ? 0 : Number(text));

export function convertSheet(employeesCsv, punchesCsv) {
  const problems = [];
  const report = (line, text) => problems.push({ line, text });

  const employees = records(employeesCsv, ['PIN', 'Name', 'Active', 'PTO', 'Sick', 'PTO Used', 'Sick Used'])
    .filter((r) => r.PIN || r.Name)
    .map((r) => ({
      id: slug(r.Name),
      pin: r.PIN,
      name: r.Name.replace(/\s+/g, ' '),
      active: r.Active.toUpperCase() !== 'FALSE',
      balances: {
        ptoGranted: number(r.PTO),
        ptoUsed: number(r['PTO Used']),
        sickGranted: number(r.Sick),
        sickUsed: number(r['Sick Used'])
      }
    }));

  const byPin = new Map(employees.map((e) => [e.pin, e]));
  if (byPin.size !== employees.length) report(0, 'Two employees share a PIN');
  if (new Set(employees.map((e) => e.id)).size !== employees.length) report(0, 'Two employees share a name');
  employees
    .filter((e) => Object.values(e.balances).some((n) => !Number.isFinite(n) || n < 0))
    .forEach((e) => report(0, `Balance is not a number for ${e.name}`));

  const punches = [];
  const leave = [];
  const blankLines = [];
  const ids = new Set();

  records(punchesCsv, ['Date', 'PIN', 'Name', 'Clock In', 'Clock Out', 'Hours', 'InEpoch', 'Note', 'Type']).forEach((r) => {
    const { line, ...cells } = r;
    if (!Object.values(cells).some(Boolean)) {
      blankLines.push(line);
      return;
    }
    const employee = byPin.get(r.PIN);
    if (!employee) return void report(line, 'PIN is not on the Employees tab');
    if (!isYmd(r.Date)) return void report(line, `Date is not readable: ${r.Date}`);

    const type = r.Type.toUpperCase();
    if (type) {
      if (type !== 'PTO' && type !== 'SICK') return void report(line, `Unknown type: ${r.Type}`);
      const days = Number(r.Hours) / 8;
      if (!(days > 0 && days <= 1)) return void report(line, `Leave hours look wrong: ${r.Hours}`);
      const id = `${employee.id}_${r.Date}`;
      if (ids.has(id)) return void report(line, 'Leave is entered twice for that day');
      ids.add(id);
      leave.push({ id, line, employeeId: employee.id, date: r.Date, type, days, note: r.Note });
      return;
    }

    const inTime = clockTime(r['Clock In']);
    const inMs = Number(r.InEpoch);
    if (!inTime || !inMs) return void report(line, 'Clock-in is not readable');
    if (officeDate(inMs) !== r.Date || officeTime(inMs) !== inTime.text) {
      return void report(line, 'Clock-in does not match its saved moment');
    }
    const id = `gs-${employee.id}-${inMs}`;
    if (ids.has(id)) return void report(line, 'The same clock-in is entered twice');

    let outMs = 0;
    if (r['Clock Out']) {
      const outTime = clockTime(r['Clock Out']);
      if (!outTime || r.Hours === '') return void report(line, 'Clock-out or hours are not readable');
      outMs = findClockOut(inMs, r.Date, outTime, Number(r.Hours));
      if (!outMs) return void report(line, `Hours ${r.Hours} do not fit ${r['Clock In']} to ${r['Clock Out']}`);
    }
    if (r.Note.length > 500) return void report(line, 'Note is too long');
    ids.add(id);
    punches.push({
      id,
      line,
      employeeId: employee.id,
      inMs,
      outMs,
      edited: /^edited/i.test(r.Note),
      note: r.Note,
      sheet: { date: r.Date, in: inTime.text, out: outMs ? clockTime(r['Clock Out']).text : '', hours: outMs ? Number(r.Hours) : null }
    });
  });

  const openShifts = new Map();
  punches
    .filter((p) => !p.outMs)
    .forEach((p) => {
      if (openShifts.has(p.employeeId)) report(p.line, 'This person has more than one open shift');
      openShifts.set(p.employeeId, p.id);
    });

  return { employees, punches, leave, openShifts, blankLines, problems };
}

export const PLACEHOLDER = 'todo.';

export function placeholderEmail(name) {
  return `${PLACEHOLDER}${slug(name)}@${COMPANY_DOMAIN}`;
}

export function applyPeople(sheet, peopleCsv) {
  const problems = sheet.problems.slice();
  const report = (line, text) => problems.push({ line, text: `people.csv: ${text}` });
  const rows = records(peopleCsv, ['Name', 'Email', 'Job role', 'Access (Employee or Admin)', 'Import (yes or no)']).filter((r) => r.Name);
  const byId = new Map(rows.map((r) => [slug(r.Name), r]));
  const emails = new Set();
  const left = new Set();
  const newPeople = [];
  const addYourself = [];
  const hasData = new Set([...sheet.punches, ...sheet.leave].map((x) => x.employeeId));

  rows.filter((r) => !sheet.employees.some((e) => e.id === slug(r.Name))).forEach((r) => report(r.line, 'Name is not in the sheet'));

  const employees = sheet.employees.flatMap((e) => {
    const row = byId.get(e.id);
    if (!row && !hasData.has(e.id)) {
      addYourself.push(e.name);
      return [];
    }
    if (!row) {
      newPeople.push(e.name);
      const email = placeholderEmail(e.name);
      emails.add(email);
      return [{ ...e, email, access: 'employee', jobRole: '' }];
    }
    const wanted = row['Import (yes or no)'].toLowerCase();
    if (wanted !== 'yes' && wanted !== 'no') report(row.line, 'Import has to be yes or no');
    if (wanted === 'no') {
      left.add(e.id);
      return [];
    }
    const access = row['Access (Employee or Admin)'].toLowerCase() || 'employee';
    const email = row.Email.toLowerCase() || placeholderEmail(e.name);
    if (access !== 'employee' && access !== 'admin') report(row.line, 'Access has to be Employee or Admin');
    if (!new RegExp(`^[a-z0-9._%+-]+@${COMPANY_DOMAIN.replace('.', '[.]')}$`).test(email)) report(row.line, 'Email is not a company email');
    if (emails.has(email)) report(row.line, 'Email is used twice');
    emails.add(email);
    return [{ ...e, email, access, jobRole: row['Job role'] }];
  });

  const kept = (item) => !left.has(item.employeeId);
  const lineOwner = new Map([...sheet.punches, ...sheet.leave].map((p) => [p.line, p.employeeId]));
  return {
    ...sheet,
    employees,
    punches: sheet.punches.filter(kept),
    leave: sheet.leave.filter(kept),
    openShifts: new Map([...sheet.openShifts].filter(([id]) => !left.has(id))),
    problems: problems.filter((p) => !left.has(lineOwner.get(p.line)) || p.text.startsWith('people.csv')),
    leftOut: {
      people: left.size,
      punches: sheet.punches.length - sheet.punches.filter(kept).length,
      leave: sheet.leave.length - sheet.leave.filter(kept).length
    },
    newPeople,
    addYourself,
    placeholders: employees.filter((e) => e.email.startsWith(PLACEHOLDER)).length
  };
}
