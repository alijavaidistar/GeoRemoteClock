import { describe, expect, test } from 'vitest';
import { gapText, groupByDay } from '../../src/lib/days.js';
import { buildReport } from '../../src/lib/report.js';
import { wallToMs } from '../../src/lib/time.js';

const at = (d, h, mi = 0) => wallToMs(2026, 11, d, h, mi, 'America/Chicago');
const punch = (id, inMs, outMs = 0) => ({ id, inMs, outMs });
const days = (...punches) => groupByDay(buildReport(punches, []).sessions);

describe('punches grouped by day', () => {
  test('a lunch break sits between two punches and is not paid', () => {
    const [day] = days(punch('b', at(23, 13), at(23, 17)), punch('a', at(23, 9), at(23, 12, 25)));
    expect(day).toMatchObject({ date: '2026-12-23', in: '09:00 AM', out: '05:00 PM', breakMinutes: 35, hours: 7.42, open: false });
    expect(day.sessions.map((s) => [s.id, s.gap.kind, s.gap.minutes])).toEqual([['a', 'none', 0], ['b', 'break', 35]]);
  });

  test('several breaks add up and an open shift stays open', () => {
    const [day] = days(
      punch('a', at(23, 8), at(23, 10)), punch('b', at(23, 10, 15), at(23, 12)), punch('c', at(23, 13), 0)
    );
    expect(day).toMatchObject({ breakMinutes: 75, hours: 3.75, open: true, out: '' });
  });

  test('a long gap is time off between shifts, not a break', () => {
    const [day] = days(punch('a', at(23, 0, 30), at(23, 5)), punch('b', at(23, 21), at(23, 23)));
    expect(day.breakMinutes).toBe(0);
    expect(day.sessions[1].gap).toEqual({ kind: 'off', minutes: 960 });
    expect(days(punch('a', at(23, 8), at(23, 9)), punch('b', at(23, 13), at(23, 14)))[0].sessions[1].gap.kind).toBe('off');
    expect(days(punch('a', at(23, 8), at(23, 9)), punch('b', at(23, 12, 59), at(23, 14)))[0].sessions[1].gap.kind).toBe('break');
  });

  test('overlaps and instant punches show no break', () => {
    const [day] = days(punch('a', at(23, 8), at(23, 12)), punch('b', at(23, 11), at(23, 13)), punch('c', at(23, 13) + 5000, at(23, 14)));
    expect(day.breakMinutes).toBe(0);
    expect(day.sessions.every((s) => s.gap.kind === 'none')).toBe(true);
  });

  test('days stay apart, and hours never change by grouping', () => {
    const list = [punch('a', at(21, 9), at(21, 17)), punch('b', at(22, 22), at(23, 6)), punch('c', at(23, 7), at(23, 9))];
    const grouped = days(...list);
    expect(grouped.map((d) => [d.date, d.sessions.length])).toEqual([['2026-12-21', 1], ['2026-12-22', 1], ['2026-12-23', 1]]);
    expect(grouped.reduce((n, d) => n + d.hours, 0)).toBe(buildReport(list, []).total);
  });

  test('break text', () => {
    expect([1, 59, 60, 65, 125, 240].map(gapText)).toEqual(['1 min', '59 min', '1 h', '1 h 05 min', '2 h 05 min', '4 h']);
  });
});
