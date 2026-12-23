import { MAX_FORGOT_SHIFT_HOURS, MAX_NORMAL_SHIFT_HOURS, OFFICE_TZ } from '../config.js';
import { formatIn, officeDate, partsIn, round2, TIME, wallToMs } from './time.js';

const HOUR_MS = 3600000;

export function shiftHours(inMs, outMs) {
  return round2(Math.max(0, outMs - inMs) / HOUR_MS);
}

export function nextPunch(openInMs, nowMs) {
  if (!openInMs) return 'in';
  if (nowMs - openInMs > MAX_NORMAL_SHIFT_HOURS * HOUR_MS) return 'forgot';
  return officeDate(openInMs) === officeDate(nowMs) ? 'out' : 'ask';
}

export function pickedOutMs(inMs, tz, hour12, minute, ampm) {
  const hour = (Number(hour12) % 12) + (ampm === 'PM' ? 12 : 0);
  const day = partsIn(inMs, tz);
  const sameDay = wallToMs(day.y, day.mo, day.d, hour, Number(minute), tz);
  return sameDay > inMs ? sameDay : wallToMs(day.y, day.mo, day.d + 1, hour, Number(minute), tz);
}

export function checkForgotOut(inMs, outMs, nowMs) {
  if (!outMs) return 'Could not read that time. Please try again.';
  if (outMs <= inMs) return 'The clock-out time has to be after you clocked in.';
  if (outMs - inMs > MAX_FORGOT_SHIFT_HOURS * HOUR_MS) {
    return `That is more than ${MAX_FORGOT_SHIFT_HOURS} hours after you clocked in. Ask an admin to fix that day.`;
  }
  if (outMs > nowMs) return 'That time has not happened yet. Pick the time you actually left.';
  return '';
}

export function forgotNote(outMs, nowMs, tz, deviceTz) {
  const entered = `${officeDate(nowMs)} ${formatIn(nowMs, OFFICE_TZ, TIME)}`;
  const zoneChanged = Boolean(deviceTz && tz && deviceTz !== tz);
  let typed = '';
  if (tz && (tz !== OFFICE_TZ || zoneChanged)) {
    typed = `; typed ${formatIn(outMs, tz, TIME)} ${tz}`;
    if (zoneChanged) typed += `, device set to ${deviceTz}`;
  }
  return `Edited - forgot clock out (entered by employee ${entered}${typed})`;
}
