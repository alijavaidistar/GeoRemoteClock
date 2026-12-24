import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { describe, expect, test } from 'vitest';
import { bookLeave, cancelLeave, getBalances, listLeave } from '../../src/data/leave.js';
import { addDays, isWeekend, rangeFor } from '../../src/lib/time.js';
import { AMY, BOB, amy, nextWeekday, seed, today, weekdaysFrom, useRules } from './helpers.js';

useRules('leave');

describe('leave', () => {
  const future = nextWeekday(addDays(today, 7));

  test('booking PTO charges the balance and cancelling gives it back', async () => {
    const dates = weekdaysFrom(future, 7);
    expect(await bookLeave(amy(), AMY, 'amy@geometris.com', 'PTO', dates)).toEqual({ booked: dates, error: null });
    expect((await getBalances(amy(), AMY)).ptoUsed).toBe(7);
    const list = await listLeave(amy(), { employeeId: AMY, start: today });
    expect(list.map((l) => l.date)).toEqual(dates);
    await cancelLeave(amy(), AMY, list[0].id);
    expect((await getBalances(amy(), AMY)).ptoUsed).toBe(6);
  });

  test('more than the balance is refused', async () => {
    await seed((db) => updateDoc(doc(db, 'balances', AMY), { ptoUsed: 9 }));
    const result = await bookLeave(amy(), AMY, 'amy@geometris.com', 'PTO', weekdaysFrom(future, 2));
    expect(result.booked).toEqual([]);
    expect(result.error.code).toBe('permission-denied');
    expect((await getBalances(amy(), AMY)).ptoUsed).toBe(9);
  });

  test('the same day cannot be booked twice', async () => {
    await bookLeave(amy(), AMY, 'amy@geometris.com', 'PTO', [future]);
    expect((await bookLeave(amy(), AMY, 'amy@geometris.com', 'PTO', [future])).error).toBeTruthy();
    expect((await getBalances(amy(), AMY)).ptoUsed).toBe(1);
  });

  test('wrong dates are refused', async () => {
    const book = (type, date) => bookLeave(amy(), AMY, 'amy@geometris.com', type, [date]);
    let saturday = addDays(today, 3);
    while (new Date(`${saturday}T00:00:00Z`).getUTCDay() !== 6) saturday = addDays(saturday, 1);
    expect((await book('PTO', saturday)).error).toBeTruthy();
    expect((await book('PTO', nextWeekday(addDays(today, -3), -1))).error).toBeTruthy();
    expect((await book('PTO', nextWeekday(addDays(today, 370)))).error).toBeTruthy();
    expect((await book('SICK', nextWeekday(addDays(today, 2)))).error).toBeTruthy();
    expect((await book('SICK', nextWeekday(addDays(rangeFor(today).start, -1), -1))).error).toBeTruthy();
    expect((await getBalances(amy(), AMY)).ptoUsed).toBe(0);
  });

  test.skipIf(isWeekend(today))('sick leave can be booked for today', async () => {
    expect((await bookLeave(amy(), AMY, 'amy@geometris.com', 'SICK', [today])).error).toBe(null);
    expect((await getBalances(amy(), AMY)).sickUsed).toBe(1);
  });

  test('leave cannot be taken without paying for it', async () => {
    const db = amy();
    const id = `${AMY}_${future}`;
    const leave = {
      employeeId: AMY, date: future, type: 'PTO', days: 1, note: '',
      bookedAt: serverTimestamp(), bookedBy: 'amy@geometris.com'
    };
    await assertFails(setDoc(doc(db, 'leave', id), leave));

    const [a, b] = weekdaysFrom(future, 2);
    const batch = writeBatch(db);
    batch.update(doc(db, 'balances', AMY), {
      ptoUsed: 1,
      lastChange: { action: 'book', type: 'PTO', ids: [`${AMY}_${a}`], at: serverTimestamp() }
    });
    batch.set(doc(db, 'leave', `${AMY}_${a}`), { ...leave, date: a });
    batch.set(doc(db, 'leave', `${AMY}_${b}`), { ...leave, date: b });
    await assertFails(batch.commit());
  });

  test('travel books and cancels without touching the balance', async () => {
    const [a, b] = weekdaysFrom(future, 2);
    expect((await bookLeave(amy(), AMY, 'amy@geometris.com', 'TRAVEL', [a])).error).toBe(null);
    expect((await bookLeave(amy(), AMY, 'amy@geometris.com', 'TRAVEL', [b])).error).toBe(null);
    expect((await bookLeave(amy(), AMY, 'amy@geometris.com', 'PTO', [a])).error).toBeTruthy();
    const list = await listLeave(amy(), { employeeId: AMY, start: today });
    expect(list.map((l) => l.type)).toEqual(['TRAVEL', 'TRAVEL']);
    expect(await getBalances(amy(), AMY)).toEqual({ ptoGranted: 10, ptoUsed: 0, sickGranted: 5, sickUsed: 0 });
    await cancelLeave(amy(), AMY, list[0].id);
    expect(await listLeave(amy(), { employeeId: AMY, start: today })).toHaveLength(1);
  });

  test('travel still follows the date and owner rules, and other types are refused', async () => {
    const past = nextWeekday(addDays(today, -3), -1);
    expect((await bookLeave(amy(), AMY, 'amy@geometris.com', 'TRAVEL', [past])).error).toBeTruthy();
    expect((await bookLeave(amy(), BOB, 'amy@geometris.com', 'TRAVEL', [future])).error).toBeTruthy();
    for (const type of ['UNPAID', 'HOLIDAY']) {
      expect((await bookLeave(amy(), AMY, 'amy@geometris.com', type, [future])).error.code).toBe('permission-denied');
    }
    await bookLeave(amy(), AMY, 'amy@geometris.com', 'TRAVEL', [future]);
    await assertFails(updateDoc(doc(amy(), 'leave', `${AMY}_${future}`), { type: 'PTO' }));
  });

  test('balances cannot be changed directly', async () => {
    const ref = doc(amy(), 'balances', AMY);
    await assertFails(updateDoc(ref, { ptoGranted: 99 }));
    await assertFails(updateDoc(ref, { ptoUsed: 0 }));
    await seed((db) => updateDoc(doc(db, 'balances', AMY), { ptoUsed: 3 }));
    await assertFails(updateDoc(ref, {
      ptoUsed: 2,
      lastChange: { action: 'cancel', type: 'PTO', ids: [`${AMY}_${future}`], at: serverTimestamp() }
    }));
  });

  test('a refund and a cancelled day always go together', async () => {
    await bookLeave(amy(), AMY, 'amy@geometris.com', 'PTO', [future]);
    const id = `${AMY}_${future}`;
    await assertFails(updateDoc(doc(amy(), 'balances', AMY), {
      ptoUsed: 0,
      lastChange: { action: 'cancel', type: 'PTO', ids: [id], at: serverTimestamp() }
    }));
    await assertFails(deleteDoc(doc(amy(), 'leave', id)));
    await assertSucceeds(cancelLeave(amy(), AMY, id));
  });

  test('past leave and other people\'s leave cannot be cancelled', async () => {
    const past = addDays(today, -5);
    await seed(async (db) => {
      for (const [id, date] of [[AMY, past], [BOB, future]]) {
        await setDoc(doc(db, 'leave', `${id}_${date}`), {
          employeeId: id, date, type: 'PTO', days: 1, note: '', bookedAt: Timestamp.now(), bookedBy: 'x'
        });
        await updateDoc(doc(db, 'balances', id), { ptoUsed: 1 });
      }
    });
    await assertFails(cancelLeave(amy(), AMY, `${AMY}_${past}`));
    await assertFails(cancelLeave(amy(), AMY, `${BOB}_${future}`));
    await assertFails(deleteDoc(doc(amy(), 'leave', `${BOB}_${future}`)));
  });
});
