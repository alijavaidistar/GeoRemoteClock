import { LEAVE_LABEL } from './leave.js';

function safeCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows) {
  return rows.map((row) => row.map(safeCell).join(',')).join('\r\n');
}

export function reportRows(people) {
  const rows = [['Employee', 'Date', 'Type', 'Clock In', 'Clock Out', 'Hours', 'Days off', 'Note']];
  people.forEach(({ employee, report }) => {
    report.sessions.forEach((s) =>
      rows.push([employee.name, s.date, 'Worked', s.in, s.out || 'still in', s.hours ?? '', '', s.note])
    );
    report.leave.forEach((l) => rows.push([employee.name, l.date, LEAVE_LABEL[l.type], '', '', l.hours, l.days, l.note || '']));
  });
  return rows;
}

export function saveFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
