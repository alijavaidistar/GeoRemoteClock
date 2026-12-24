import { describe, expect, test } from 'vitest';
import { documentsFor } from '../../scripts/migrate.mjs';
import { planSync, useLiveIds } from '../../scripts/sync.mjs';

const doc = (id, data) => ['punches', id, data];
const live = (...docs) => new Map(docs.map(([name, id, data]) => [`${name}/${id}`, { ...data, updateTime: 't1' }]));
const names = (items) => items.map((x) => x.id);

describe('bringing in the newest sheet', () => {
  const open = { employeeId: 'ana', clockIn: new Date(1000), clockOut: null };
  const closed = { ...open, clockOut: new Date(9000) };
  const liveOpen = { employeeId: 'ana', clockIn: 1000, clockOut: null };

  test('new rows are added and finished shifts are updated', () => {
    const plan = planSync([doc('a', open)], [doc('a', closed), doc('b', open)], live(doc('a', liveOpen)));
    expect(names(plan.add)).toEqual(['b']);
    expect(plan.update).toMatchObject([{ id: 'a', updateTime: 't1' }]);
    expect(plan.conflicts).toEqual([]);
  });

  test('rows removed from the sheet are removed, and running it twice changes nothing', () => {
    expect(names(planSync([doc('a', open)], [], live(doc('a', liveOpen))).remove)).toEqual(['a']);
    const again = planSync([doc('a', open)], [doc('a', closed)], live(doc('a', { ...liveOpen, clockOut: 9000 })));
    expect([again.add, again.update, again.remove, again.conflicts]).toEqual([[], [], [], []]);
  });

  test('changes made on the live site are kept', () => {
    const fixed = { ...liveOpen, clockOut: 5000 };
    const plan = planSync([doc('a', open), doc('b', open)], [doc('a', open), doc('b', open)], live(doc('a', fixed)));
    expect(plan.keptLive).toHaveLength(2);
    expect([plan.add, plan.update, plan.remove, plan.conflicts]).toEqual([[], [], [], []]);
  });

  test('a change on both sides is reported and never guessed', () => {
    const fixed = { ...liveOpen, clockOut: 5000 };
    const both = planSync([doc('a', open)], [doc('a', closed)], live(doc('a', fixed)));
    expect(both.conflicts).toHaveLength(1);
    expect(both.update).toEqual([]);
    expect(planSync([doc('a', open)], [], live(doc('a', fixed))).conflicts).toHaveLength(1);
    expect(planSync([doc('a', open)], [doc('a', closed)], live()).conflicts).toHaveLength(1);
    expect(planSync([], [doc('a', open)], live(doc('a', fixed))).conflicts).toHaveLength(1);
  });

  test('things that only exist on the live site are never touched', () => {
    const plan = planSync([], [], live(doc('test-punch', liveOpen)));
    expect([plan.add, plan.update, plan.remove, plan.conflicts, plan.keptLive]).toEqual([[], [], [], [], []]);
  });

  test('extra live fields and save times do not count as a change', () => {
    const want = ['balances', 'ana', { ptoUsed: 1 }];
    const plan = planSync([['balances', 'ana', { ptoUsed: 0 }]], [want], live(['balances', 'ana', { ptoUsed: 0, lastChange: {} }]));
    expect(names(plan.update)).toEqual(['ana']);
    const status = (at) => ['status', 'ana', { openPunchId: null, updatedAt: at }];
    expect(planSync([status(new Date(1))], [status(new Date(2))], live(status(3))).update).toEqual([]);
  });

  test('someone already added on the live site gets their sheet punches', () => {
    const sheet = {
      employees: [{ id: 'cam-new', name: 'Cam New', email: 'todo.cam-new@geometris.com', active: true, jobRole: '', access: 'employee', balances: {} }],
      punches: [{ id: 'gs-cam-new-1', employeeId: 'cam-new', inMs: 1, outMs: 0, edited: false, note: '' }],
      leave: [{ id: 'cam-new_2026-12-28', employeeId: 'cam-new', date: '2026-12-28', type: 'PTO', days: 1, note: '' }],
      openShifts: new Map([['cam-new', 'gs-cam-new-1']])
    };
    const people = [{ id: 'X9', name: 'Cam New', email: 'cam@geometris.com', active: true, jobRole: 'Sales' }];
    const result = useLiveIds(sheet, people);
    expect(result.joined).toEqual(['Cam New']);
    const paths = documentsFor(result.sheet).map(([name, id]) => `${name}/${id}`);
    expect(paths).toEqual(['employees/X9', 'logins/cam@geometris.com', 'balances/X9', 'status/X9', 'punches/gs-cam-new-1', 'leave/X9_2026-12-28']);
    expect(result.sheet.openShifts.get('X9')).toBe('gs-cam-new-1');
    expect(useLiveIds(sheet, [...people, { ...people[0], id: 'cam-new' }]).joined).toEqual([]);
    expect(useLiveIds(sheet, []).joined).toEqual([]);
  });
});
