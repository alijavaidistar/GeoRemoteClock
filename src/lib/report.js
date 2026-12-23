import { leaveHours, usesBalance } from './leave.js';
import { shiftHours } from './punch.js';
import { officeDate, officeTime, round2 } from './time.js';

export function buildReport(punches, leave) {
  const sessions = punches
    .slice()
    .sort((a, b) => a.inMs - b.inMs)
    .map((p) => ({
      id: p.id,
      date: officeDate(p.inMs),
      in: officeTime(p.inMs),
      out: p.outMs ? officeTime(p.outMs) : '',
      inMs: p.inMs,
      outMs: p.outMs || 0,
      hours: p.outMs ? shiftHours(p.inMs, p.outMs) : null,
      edited: Boolean(p.edited),
      note: p.note || ''
    }));

  const workedOn = new Set(sessions.map((s) => s.date));
  const daysOff = leave
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((l) => ({ ...l, hours: leaveHours(l.type, l.days), alsoWorked: usesBalance(l.type) && workedOn.has(l.date) }));

  const sumLeave = (type, key) =>
    round2(daysOff.filter((l) => l.type === type).reduce((n, l) => n + l[key], 0));

  return {
    sessions,
    leave: daysOff,
    total: round2(sessions.reduce((n, s) => n + (s.hours || 0), 0)),
    open: sessions.some((s) => s.hours === null),
    editedCount: sessions.filter((s) => s.edited).length,
    alsoWorkedDays: daysOff.filter((l) => l.alsoWorked).length,
    ptoHours: sumLeave('PTO', 'hours'),
    sickHours: sumLeave('SICK', 'hours'),
    unpaidDays: sumLeave('UNPAID', 'days'),
    travelDays: sumLeave('TRAVEL', 'days')
  };
}

export function workedOnDate(sessions, date) {
  return round2(sessions.filter((s) => s.date === date).reduce((n, s) => n + (s.hours || 0), 0));
}
