import { describe, expect, test } from 'vitest';
import { KEEP_CURRENT_MS, KEEP_PAST_MS } from '../../src/config.js';
import { createMemory } from '../../src/lib/memory.js';
import { cutTo, isInside, keepFor, withPerson } from '../../src/lib/range.js';
import { rangeFor, wallToMs } from '../../src/lib/time.js';

function setup() {
  const s = { now: 0, reads: 0 };
  const memory = createMemory(() => s.now);
  const read = (value) => async () => {
    s.reads += 1;
    return value;
  };
  return { s, memory, read };
}

describe('what stays loaded', () => {
  test('the same period is read once until it gets old', async () => {
    const { s, memory, read } = setup();
    expect(await memory.load('a', 100, read('first'))).toBe('first');
    s.now = 99;
    expect(await memory.load('a', 100, read('second'))).toBe('first');
    expect(s.reads).toBe(1);
    s.now = 100;
    expect(await memory.load('a', 100, read('second'))).toBe('second');
    expect(s.reads).toBe(2);
  });

  test('two screens asking at once share one read', async () => {
    const { s, memory, read } = setup();
    await Promise.all([memory.load('a', 100, read(1)), memory.load('a', 100, read(1))]);
    expect(s.reads).toBe(1);
  });

  test('a failed read is not remembered', async () => {
    const { memory, read } = setup();
    await expect(memory.load('a', 100, () => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
    expect(await memory.load('a', 100, read('ok'))).toBe('ok');
  });

  test('a slow old read cannot come back after a clear', async () => {
    const { memory, read } = setup();
    let finish;
    const slow = memory.load('a', 100, () => new Promise((r) => { finish = r; }));
    memory.clear();
    expect(await memory.load('a', 100, read('new'))).toBe('new');
    finish('old');
    await slow;
    expect(await memory.load('a', 100, read('again'))).toBe('new');
  });

  test('a change updates one period, forgets the others and keeps its age', async () => {
    const { s, memory, read } = setup();
    await memory.load('a', 100, read(1));
    await memory.load('b', 100, read(5));
    s.now = 60;
    memory.change('a', async (v) => v + 1);
    expect(await memory.load('a', 100, read(9))).toBe(2);
    expect(await memory.load('b', 100, read(6))).toBe(6);
    s.now = 100;
    expect(await memory.load('a', 100, read(9))).toBe(9);
  });

  test('a finished period is kept longer than the running one', () => {
    const today = '2026-12-24';
    expect(keepFor(rangeFor(today), today)).toBe(KEEP_CURRENT_MS);
    expect(keepFor(rangeFor(today, 'period', -1), today)).toBe(KEEP_PAST_MS);
  });
});

describe('using what is already loaded', () => {
  const punch = (employeeId, d, h, mi = 0) => ({ employeeId, inMs: wallToMs(2026, 11, d, h, mi, 'America/Chicago') });

  test('weeks of this pay period sit inside it, earlier ones do not', () => {
    const period = rangeFor('2027-01-04');
    expect(isInside(rangeFor('2027-01-04', 'week'), period)).toBe(true);
    expect(isInside(rangeFor('2027-01-04', 'week', -1), period)).toBe(true);
    expect(isInside(rangeFor('2027-01-04', 'week', -2), period)).toBe(false);
  });

  test('cutting keeps only the days in range, by Houston date', () => {
    const all = {
      punches: [punch('x', 22, 23, 59), punch('x', 23, 0), punch('x', 29, 23, 59), punch('x', 30, 0)],
      leave: ['2026-12-22', '2026-12-23', '2026-12-29', '2026-12-30'].map((date) => ({ date }))
    };
    const cut = cutTo({ start: '2026-12-23', end: '2026-12-29' }, all);
    expect(cut.punches).toEqual(all.punches.slice(1, 3));
    expect(cut.leave.map((l) => l.date)).toEqual(['2026-12-23', '2026-12-29']);
  });

  test('one person is swapped and everyone else stays', () => {
    const [a, b, c] = [punch('x', 23, 8), punch('y', 23, 9), punch('x', 24, 8)];
    const all = { punches: [a, b], leave: [{ employeeId: 'x', date: '1' }, { employeeId: 'y', date: '2' }] };
    expect(withPerson(all, 'x', { punches: [c], leave: [] })).toEqual({
      punches: [b, c],
      leave: [{ employeeId: 'y', date: '2' }]
    });
  });
});
