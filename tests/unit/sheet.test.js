import { describe, expect, test } from 'vitest';
import { applyPeople, convertSheet, decode, findClockOut, parseCsv, slug } from '../../scripts/sheet.mjs';
import { shiftHours } from '../../src/lib/punch.js';
import { officeTime, wallToMs } from '../../src/lib/time.js';

const central = (y, m, d, h, mi, s = 0) => wallToMs(y, m - 1, d, h, mi, 'America/Chicago') + s * 1000;
const time = (hour, minute, text) => ({ hour, minute, text });

const people = [
  'PIN ,Name   ,Active,PTO,Sick,PTO Used,Sick Used',
  '1111,Ana Peña,TRUE,10,4,2.5,',
  '2222,Ben Test,FALSE,,,,'
].join('\r\n');

const punchSheet = (...rows) =>
  ['Date ,PIN,Name,Clock In,Clock Out,Hours,InEpoch,Note,Type', ...rows].join('\r\n');

describe('reading the sheet', () => {
  test('quotes, commas, line breaks and special letters survive', () => {
    expect(parseCsv('\ufeffa,"b, ""c""\nd",ñ\r\n1,,')).toEqual([['a', 'b, "c"\nd', 'ñ'], ['1', '', '']]);
    expect(slug('Ana  Peña')).toBe('ana-pena');
  });

  test('clock-out keeps both the shown time and the exact hours', () => {
    const start = central(2026, 11, 5, 9, 17, 42);
    const cases = [
      [central(2026, 11, 5, 17, 3, 10), time(17, 3, '05:03 PM')],
      [central(2026, 11, 6, 2, 30, 0), time(2, 30, '02:30 AM')],
      [central(2026, 11, 6, 9, 57, 50), time(9, 57, '09:57 AM')],
      [start + 9000, time(9, 17, '09:17 AM')]
    ];
    for (const [end, shown] of cases) {
      const hours = shiftHours(start, end);
      const found = findClockOut(start, '2026-11-05', shown, hours);
      expect(officeTime(found)).toBe(shown.text);
      expect(shiftHours(start, found)).toBe(hours);
    }
  });

  test('clock-out works on both daylight saving nights', () => {
    const fall = central(2026, 10, 31, 22, 0);
    expect(shiftHours(fall, findClockOut(fall, '2026-10-31', time(6, 0, '06:00 AM'), 9))).toBe(9);
    expect(shiftHours(fall, findClockOut(fall, '2026-10-31', time(1, 30, '01:30 AM'), 4.5))).toBe(4.5);
    const spring = central(2027, 3, 13, 22, 0);
    expect(shiftHours(spring, findClockOut(spring, '2027-03-13', time(6, 0, '06:00 AM'), 7))).toBe(7);
  });

  test('hours that cannot be true are refused, not adjusted', () => {
    const start = central(2026, 11, 5, 9, 0);
    expect(findClockOut(start, '2026-11-05', time(17, 0, '05:00 PM'), 3)).toBe(0);
  });
});

describe('converting the sheet', () => {
  const inMs = central(2026, 11, 5, 9, 0, 5);

  test('punches, open shifts, leave, balances and blank rows', () => {
    const result = convertSheet(people, punchSheet(
      `2026-11-05,1111,Ana,09:00 AM,05:00 PM,8.00,${inMs},,`,
      ',,,,,,,,',
      '2026-11-06,1111,Ana,-,-,8.00,,PTO - applied by employee,PTO',
      `2026-11-05,2222,Ben,09:00 AM,,,${inMs},,`
    ));
    expect(result.problems).toEqual([]);
    expect(result.blankLines).toEqual([3]);
    expect(result.punches).toHaveLength(2);
    expect(result.leave[0]).toMatchObject({ id: 'ana-pena_2026-11-06', type: 'PTO', days: 1 });
    expect(result.openShifts.get('ben-test')).toBe(`gs-ben-test-${inMs}`);
    expect(result.employees[0].balances).toEqual({ ptoGranted: 10, ptoUsed: 2.5, sickGranted: 4, sickUsed: 0 });
    expect(result.employees[1].active).toBe(false);
  });

  test('every bad row is reported with its row number', () => {
    const row = `2026-11-05,1111,Ana,09:00 AM,05:00 PM,8.00,${inMs},,`;
    const { problems, punches } = convertSheet(people, punchSheet(
      row,
      row,
      `2026-11-05,9999,Who,09:00 AM,05:00 PM,8.00,${inMs},,`,
      `11/05/2026,1111,Ana,09:00 AM,05:00 PM,8.00,${inMs},,`,
      `2026-11-05,1111,Ana,10:00 AM,05:00 PM,8.00,${inMs},,`,
      `2026-11-05,2222,Ben,09:00 AM,05:00 PM,2.00,${inMs},,`,
      '2026-11-07,1111,Ana,-,-,8.00,,,HOLIDAY'
    ));
    expect(punches).toHaveLength(1);
    expect(problems.map((p) => p.line)).toEqual([3, 4, 5, 6, 7, 8]);
  });

  const list = (...rows) =>
    ['Name,Email,Job role,Access (Employee or Admin),Import (yes or no)', ...rows].join('\r\n');
  const both = convertSheet(people, punchSheet(
    `2026-11-05,1111,Ana,09:00 AM,05:00 PM,8.00,${inMs},,`,
    `2026-11-05,2222,Ben,09:00 AM,,,${inMs},,`,
    `2026-11-06,2222,Ben,09:00 AM,,,${inMs + 86400000},,`
  ));

  test('the people list adds emails and leaves out whoever is marked no', () => {
    expect(both.problems).toHaveLength(1);
    const result = applyPeople(both, list('Ana Peña,,,Employee,yes', 'Ben Test,,,,no'));
    expect(result.problems).toEqual([]);
    expect(result.employees).toHaveLength(1);
    expect(result.employees[0]).toMatchObject({ email: 'todo.ana-pena@geometris.com', access: 'employee', jobRole: '' });
    expect(result.leftOut).toEqual({ people: 1, punches: 2, leave: 0 });
    expect(result.openShifts.size).toBe(0);
    expect(result.placeholders).toBe(1);
    const filled = applyPeople(both, list('Ana Peña,Ana@Geometris.com,Sales,Admin,yes', 'Ben Test,,,,no'));
    expect(filled.employees[0]).toMatchObject({ email: 'ana@geometris.com', access: 'admin', jobRole: 'Sales' });
    expect(filled.placeholders).toBe(0);
  });

  test('someone not in the list and without punches is left out but named', () => {
    const quiet = convertSheet(`${people}\r\n3333,Cam New,TRUE,10,4,,`, punchSheet());
    const result = applyPeople(quiet, list('Ana Peña,,,,yes', 'Ben Test,,,,yes'));
    expect(result.problems).toEqual([]);
    expect(result.addYourself).toEqual(['Cam New']);
    expect(result.newPeople).toEqual([]);
    expect(result.employees.map((e) => e.name)).toEqual(['Ana Peña', 'Ben Test']);
  });

  test('someone in the sheet but not in the list is added as new with all their data', () => {
    const result = applyPeople(both, list('Ben Test,,,,no'));
    expect(result.problems).toEqual([]);
    expect(result.newPeople).toEqual(['Ana Peña']);
    expect(result.employees[0]).toMatchObject({ email: 'todo.ana-pena@geometris.com', access: 'employee', jobRole: '' });
    expect(result.punches).toHaveLength(1);
  });

  test('mistakes in the people list are reported', () => {
    const texts = (...rows) => applyPeople(both, list(...rows)).problems.map((p) => p.text).join(' | ');
    expect(texts('Ana Peña,ana@gmail.com,,Employee,yes', 'Ben Test,,,,no')).toMatch(/not a company email/);
    expect(texts('Ana Peña,,,Boss,yes', 'Ben Test,,,,no')).toMatch(/Employee or Admin/);
    expect(texts('Ana Peña,,,,maybe', 'Ben Test,,,,no')).toMatch(/yes or no/);
    expect(texts('Ana Peña,,,,yes', 'Ben Test,,,,no', 'Zed,,,,yes')).toMatch(/not in the sheet/);
    expect(texts('Ana Peña,a@geometris.com,,,yes', 'Ben Test,a@geometris.com,,,yes')).toMatch(/used twice/);
  });

  test('a list saved by Excel in the old Windows format still reads', () => {
    expect(decode(new Uint8Array([80, 101, 0xf1, 97]))).toBe('Peña');
    expect(decode(new TextEncoder().encode('Peña'))).toBe('Peña');
  });

  test('a missing column stops the import', () => {
    expect(() => convertSheet('PIN,Name\n1,A', punchSheet())).toThrow(/Columns not found/);
  });
});
