import { HOURS_PER_LEAVE_DAY, MAX_LEAVE_DAYS_PER_REQUEST, MAX_PTO_DAYS_AHEAD } from '../config.js';
import { addDays, countWeekendDays, isYmd, rangeFor, round2, weekdaysBetween } from './time.js';

export const LEAVE_TYPES = ['PTO', 'SICK', 'UNPAID', 'TRAVEL'];
export const LEAVE_LABEL = { PTO: 'PTO', SICK: 'Sick leave', UNPAID: 'Unpaid time off', TRAVEL: 'Travel' };
export const LEAVE_TAG = { PTO: 'PTO', SICK: 'Sick', UNPAID: 'Unpaid', TRAVEL: 'Travel' };

export function usesBalance(type) {
  return type === 'PTO' || type === 'SICK';
}

export function dayWord(n) {
  const v = round2(n);
  return `${v} day${v === 1 ? '' : 's'}`;
}

export function balanceOf(balances, type) {
  const granted = round2(type === 'PTO' ? balances?.ptoGranted : balances?.sickGranted);
  const used = round2(type === 'PTO' ? balances?.ptoUsed : balances?.sickUsed);
  return { granted, used, remaining: round2(granted - used) };
}

export function leaveHours(type, days) {
  return usesBalance(type) ? round2(days * HOURS_PER_LEAVE_DAY) : 0;
}

export function leaveWindow(type, today) {
  return type === 'SICK'
    ? { min: rangeFor(today).start, max: today }
    : { min: today, max: addDays(today, MAX_PTO_DAYS_AHEAD) };
}

export function checkLeave({ type, start, end, today, taken, balances }) {
  if (!LEAVE_TYPES.includes(type)) return { error: 'Choose a type.' };
  const last = end || start;
  if (!isYmd(start) || !isYmd(last)) return { error: 'Pick a valid date.' };
  if (last < start) return { error: 'The last day is before the first day.' };

  const dates = weekdaysBetween(start, last);
  if (!dates.length) return { error: 'That is a weekend - weekends are not counted as leave.' };
  if (dates.length > MAX_LEAVE_DAYS_PER_REQUEST) {
    return {
      error: `That is ${dates.length} working days. Please book at most ${MAX_LEAVE_DAYS_PER_REQUEST} at a time.`
    };
  }

  const window = leaveWindow(type, today);
  for (const date of dates) {
    if (type === 'SICK' && date > window.max) {
      return { error: 'Sick leave can only be recorded for today or a day already past.' };
    }
    if (type === 'SICK' && date < window.min) {
      return {
        error: `Sick leave only goes back to the start of this pay period (${window.min}). Ask an admin for anything earlier.`
      };
    }
    if (type !== 'SICK' && date < window.min) {
      return { error: `${LEAVE_LABEL[type]} can only be booked for today or a future day.` };
    }
    if (type !== 'SICK' && date > window.max) {
      return { error: `${LEAVE_LABEL[type]} can only be booked up to a year ahead.` };
    }
  }

  const clash = dates.find((d) => taken?.[d]);
  if (clash) return { error: `${clash} is already booked as ${LEAVE_LABEL[taken[clash]]}.` };
  const result = { dates, skippedWeekend: countWeekendDays(start, last) };
  if (!usesBalance(type)) return result;

  const balance = balanceOf(balances, type);
  if (balance.granted <= 0) {
    return { error: `No ${LEAVE_LABEL[type]} has been allocated to you yet. Ask an admin.` };
  }
  if (dates.length > balance.remaining) {
    return {
      error: `Not enough ${LEAVE_LABEL[type]} left: you have ${dayWord(balance.remaining)} and this needs ${dayWord(dates.length)}.`
    };
  }

  return result;
}
