import { describe, expect, test } from 'vitest';
import { checkLeave, LEAVE_LABEL, LEAVE_TYPES, leaveWindow } from '../../src/lib/leave.js';
import { checkForgotOut, forgotNote, nextPunch, pickedOutMs, shiftHours } from '../../src/lib/punch.js';
import { buildReport, workedOnDate } from '../../src/lib/report.js';
import {
  addDays, clockText, countWeekendDays, isYmd, msToOfficeInput, officeDate, officeDayStart, officeInputToMs,
  officeTime, rangeFor, wallToMs, weekdaysBetween, zoneCity, zoneOptions
} from '../../src/lib/time.js';

const central = (y, m, d, h, mi = 0) => wallToMs(y, m - 1, d, h, mi, 'America/Chicago');

describe('dates and pay periods', () => {
  test('pay periods run Wednesday to Tuesday from the anchor', () => {
    expect(rangeFor('2026-08-19')).toEqual({ start: '2026-08-19', end: '2026-09-01' });
    expect(rangeFor('2026-09-01')).toEqual({ start: '2026-08-19', end: '2026-09-01' });
    expect(rangeFor('2026-09-02')).toEqual({ start: '2026-09-02', end: '2026-09-15' });
    expect(rangeFor('2026-12-23')).toEqual({ start: '2026-12-23', end: '2027-01-05' });
    expect(rangeFor('2026-12-22')).toEqual({ start: '2026-12-09', end: '2026-12-22' });
  });

  test('weeks and earlier or later periods', () => {
    expect(rangeFor('2026-12-23', 'week')).toEqual({ start: '2026-12-23', end: '2026-12-29' });
    expect(rangeFor('2026-12-23', 'period', -1)).toEqual({ start: '2026-12-09', end: '2026-12-22' });
    expect(rangeFor('2026-12-23', 'period', 1)).toEqual({ start: '2027-01-06', end: '2027-01-19' });
    expect(rangeFor('2026-08-18')).toEqual({ start: '2026-08-05', end: '2026-08-18' });
  });

  test('pay periods hold across daylight saving changes', () => {
    for (let day = '2026-08-19', n = 0; n < 800; n++, day = addDays(day, 1)) {
      const { start, end } = rangeFor(day);
      expect(start <= day && day <= end).toBe(true);
      expect(new Date(`${start}T00:00:00Z`).getUTCDay()).toBe(3);
    }
  });

  test('weekends are skipped', () => {
    expect(weekdaysBetween('2026-12-24', '2026-12-29')).toEqual([
      '2026-12-24', '2026-12-25', '2026-12-28', '2026-12-29'
    ]);
    expect(countWeekendDays('2026-12-24', '2026-12-29')).toBe(2);
  });

  test('invalid dates are rejected', () => {
    expect(isYmd('2026-02-30')).toBe(false);
    expect(isYmd('2026-2-3')).toBe(false);
    expect(isYmd('')).toBe(false);
    expect(isYmd('2028-02-29')).toBe(true);
  });

  test('office day and time use Central time', () => {
    expect(officeDate(Date.UTC(2026, 11, 23, 5, 59))).toBe('2026-12-22');
    expect(officeDate(Date.UTC(2026, 11, 23, 6, 0))).toBe('2026-12-23');
    expect(officeDate(Date.UTC(2026, 6, 1, 5, 0))).toBe('2026-07-01');
    expect(officeTime(Date.UTC(2026, 11, 23, 15, 5))).toBe('09:05 AM');
    expect(officeDayStart('2026-12-23')).toBe(Date.UTC(2026, 11, 23, 6));
    expect(officeDayStart('2026-07-01')).toBe(Date.UTC(2026, 6, 1, 5));
  });

  test('messages show local time first and Houston time when it differs', () => {
    const ms = wallToMs(2026, 11, 28, 9, 0, 'Asia/Karachi');
    expect(clockText(ms, 'Asia/Karachi')).toBe('9:00 AM your time (10:00 PM Houston time)');
    expect(clockText(ms, 'America/Chicago')).toBe('10:00 PM');
    expect(clockText(ms, 'America/Mexico_City')).toBe('10:00 PM');
  });

  test('city names come from the time zone', () => {
    expect(['Asia/Karachi', 'America/Mexico_City', 'Asia/Calcutta', 'UTC'].map(zoneCity)).toEqual(['Karachi', 'Mexico City', 'Kolkata', 'UTC']);
  });

  test('admin date inputs survive a round trip', () => {
    for (const value of ['2026-12-23T09:15', '2026-07-01T00:00', '2026-03-08T03:30', '2026-11-01T12:00']) {
      expect(msToOfficeInput(officeInputToMs(value))).toBe(value);
    }
    expect(officeInputToMs('')).toBe(0);
  });

  test('time zone list includes the office and the device', () => {
    const zones = zoneOptions(central(2026, 12, 23, 9), 'Asia/Karachi').map((z) => z.tz);
    expect(zones).toContain('America/Chicago');
    expect(zones).toContain('Asia/Karachi');
  });
});

describe('punching', () => {
  test('first punch clocks in and same-day punch clocks out', () => {
    expect(nextPunch(0, central(2026, 12, 23, 9))).toBe('in');
    expect(nextPunch(central(2026, 12, 23, 9), central(2026, 12, 23, 17))).toBe('out');
  });

  test('a shift across midnight asks instead of assuming it was forgotten', () => {
    const start = wallToMs(2026, 11, 22, 9, 0, 'Asia/Karachi');
    const end = wallToMs(2026, 11, 22, 18, 0, 'Asia/Karachi');
    expect(officeDate(start)).toBe('2026-12-21');
    expect(officeDate(end)).toBe('2026-12-22');
    expect(nextPunch(start, end)).toBe('ask');
    expect(shiftHours(start, end)).toBe(9);
  });

  test('a shift left open too long is treated as forgotten', () => {
    expect(nextPunch(central(2026, 12, 22, 9), central(2026, 12, 23, 9))).toBe('forgot');
  });

  test('picked clock-out lands on the first match after clock-in', () => {
    const start = central(2026, 12, 22, 9);
    expect(pickedOutMs(start, 'America/Chicago', '05', '00', 'PM')).toBe(central(2026, 12, 22, 17));
    expect(pickedOutMs(start, 'America/Chicago', '02', '00', 'AM')).toBe(central(2026, 12, 23, 2));
    expect(pickedOutMs(central(2026, 12, 31, 20), 'America/Chicago', '01', '30', 'AM')).toBe(central(2027, 1, 1, 1, 30));
  });

  test('picked clock-out in another zone converts to the right moment', () => {
    const start = wallToMs(2026, 11, 22, 9, 0, 'Asia/Karachi');
    const out = pickedOutMs(start, 'Asia/Karachi', '06', '00', 'PM');
    expect(shiftHours(start, out)).toBe(9);
    expect(officeTime(out)).toBe('07:00 AM');
  });

  test('hours are right on daylight saving nights', () => {
    expect(shiftHours(central(2026, 10, 31, 22), central(2026, 11, 1, 6))).toBe(9);
    expect(shiftHours(central(2027, 3, 13, 22), central(2027, 3, 14, 6))).toBe(7);
  });

  test('bad forgotten clock-outs are refused', () => {
    const start = central(2026, 12, 22, 9);
    const now = central(2026, 12, 23, 9);
    expect(checkForgotOut(start, central(2026, 12, 22, 17), now)).toBe('');
    expect(checkForgotOut(start, start, now)).toMatch(/after you clocked in/);
    expect(checkForgotOut(start, central(2026, 12, 23, 9, 1), now + 3600000)).toMatch(/more than 24 hours/);
    expect(checkForgotOut(central(2026, 12, 23, 1), central(2026, 12, 23, 10), now)).toMatch(/not happened yet/);
    expect(checkForgotOut(start, 0, now)).toMatch(/Could not read/);
  });

  test('forgotten clock-out note records a changed time zone', () => {
    const now = central(2026, 12, 23, 9);
    const out = central(2026, 12, 22, 17);
    expect(forgotNote(out, now, 'America/Chicago', 'America/Chicago'))
      .toBe('Edited - forgot clock out (entered by employee 2026-12-23 09:00 AM)');
    expect(forgotNote(out, now, 'Asia/Karachi', 'America/Chicago'))
      .toBe('Edited - forgot clock out (entered by employee 2026-12-23 09:00 AM; typed 04:00 AM Asia/Karachi, device set to America/Chicago)');
  });
});

describe('leave', () => {
  const base = {
    type: 'PTO',
    start: '2026-12-28',
    end: '2026-12-29',
    today: '2026-12-23',
    taken: {},
    balances: { ptoGranted: 10, ptoUsed: 7, sickGranted: 5, sickUsed: 0 }
  };

  test('valid PTO returns only weekdays', () => {
    expect(checkLeave(base)).toEqual({ dates: ['2026-12-28', '2026-12-29'], skippedWeekend: 0 });
    expect(checkLeave({ ...base, start: '2026-12-25', end: '2026-12-28' }))
      .toEqual({ dates: ['2026-12-25', '2026-12-28'], skippedWeekend: 2 });
    expect(checkLeave({ ...base, end: '' }).dates).toEqual(['2026-12-28']);
  });

  test('sick leave stays inside this pay period and never in the future', () => {
    const sick = { ...base, type: 'SICK', start: '2026-12-23', end: '2026-12-23' };
    expect(checkLeave(sick).dates).toEqual(['2026-12-23']);
    expect(checkLeave({ ...sick, end: '2026-12-24' }).error).toMatch(/today or a day already past/);
    expect(checkLeave({ ...sick, start: '2026-12-22' }).error).toMatch(/start of this pay period/);
    expect(leaveWindow('SICK', '2026-12-30')).toEqual({ min: '2026-12-23', max: '2026-12-30' });
  });

  test('bad requests are refused with a reason', () => {
    expect(checkLeave({ ...base, start: '2026-12-22' }).error).toMatch(/today or a future day/);
    expect(checkLeave({ ...base, start: '2026-12-26', end: '2026-12-27' }).error).toMatch(/weekend/);
    expect(checkLeave({ ...base, end: '2026-12-27' }).error).toMatch(/before the first day/);
    expect(checkLeave({ ...base, start: '2026-02-30' }).error).toMatch(/valid date/);
    expect(checkLeave({ ...base, type: 'OTHER' }).error).toMatch(/Choose a type/);
    expect(checkLeave({ ...base, end: '2026-12-31' }).error).toMatch(/you have 3 days and this needs 4 days/);
    expect(checkLeave({ ...base, taken: { '2026-12-29': 'SICK' } }).error).toMatch(/already booked as sick leave/);
    expect(checkLeave({ ...base, balances: {} }).error).toMatch(/allocated/);
    expect(checkLeave({ ...base, end: '2027-03-01', balances: { ptoGranted: 90 } }).error).toMatch(/at most 30/);
    expect(checkLeave({ ...base, start: '2027-12-27', end: '2027-12-27' }).error).toMatch(/year ahead/);
  });

  test('a weekend at the edge of a request is skipped, not refused', () => {
    const friday = { ...base, type: 'SICK', today: '2027-01-08', start: '2027-01-07', end: '2027-01-10' };
    expect(checkLeave(friday)).toEqual({ dates: ['2027-01-07', '2027-01-08'], skippedWeekend: 2 });
    const monday = { ...base, today: '2026-12-28', start: '2026-12-26', end: '2026-12-29' };
    expect(checkLeave(monday)).toEqual({ dates: ['2026-12-28', '2026-12-29'], skippedWeekend: 2 });
  });

  test('travel needs no balance but keeps the date rules', () => {
    const trip = { ...base, type: 'TRAVEL', balances: {}, end: '2027-01-15' };
    expect(checkLeave(trip).dates).toHaveLength(15);
    expect(checkLeave({ ...trip, start: '2026-12-22' }).error).toMatch(/today or a future day/);
    expect(checkLeave({ ...trip, taken: { '2026-12-28': 'TRAVEL' } }).error).toMatch(/already booked as travel/);
  });

  test('the only choices are time off, sick and travel', () => {
    expect(LEAVE_TYPES.map((type) => LEAVE_LABEL[type])).toEqual(['Time off', 'Sick leave', 'Travel']);
    expect(checkLeave({ ...base, type: 'UNPAID' }).error).toMatch(/Choose a type/);
    expect(checkLeave({ ...base, balances: {} }).error).toBe('No time off has been allocated to you yet. Ask an admin.');
  });
});

describe('reports', () => {
  const punches = [
    { id: 'b', inMs: central(2026, 12, 24, 9), outMs: 0 },
    { id: 'a', inMs: central(2026, 12, 23, 9), outMs: central(2026, 12, 23, 17, 30), edited: true, note: 'x' },
    { id: 'c', inMs: central(2026, 12, 23, 22), outMs: central(2026, 12, 24, 1) }
  ];
  const leave = [
    { id: 'l2', date: '2026-12-28', type: 'SICK', days: 1 },
    { id: 'l1', date: '2026-12-23', type: 'PTO', days: 1 }
  ];

  test('totals, open shifts, edits and double-paid days', () => {
    const r = buildReport(punches, leave);
    expect(r.total).toBe(11.5);
    expect(r.open).toBe(true);
    expect(r.editedCount).toBe(1);
    expect(r.ptoHours).toBe(8);
    expect(r.sickHours).toBe(8);
    expect(r.alsoWorkedDays).toBe(1);
    expect(r.sessions.map((s) => s.id)).toEqual(['a', 'c', 'b']);
    expect(r.leave.map((l) => l.id)).toEqual(['l1', 'l2']);
    expect(workedOnDate(r.sessions, '2026-12-23')).toBe(11.5);
  });

  test('travel counts days, adds no hours and is not paid twice', () => {
    const r = buildReport(punches, [
      { id: 't', date: '2026-12-23', type: 'TRAVEL', days: 1 },
      { id: 'u', date: '2026-12-29', type: 'TRAVEL', days: 0.5 }
    ]);
    expect(r).toMatchObject({ total: 11.5, ptoHours: 0, sickHours: 0, travelDays: 1.5, alsoWorkedDays: 0 });
  });

  test('empty report', () => {
    expect(buildReport([], [])).toMatchObject({ total: 0, open: false, ptoHours: 0, sickHours: 0 });
  });
});
