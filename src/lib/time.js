import { OFFICE_TZ, PERIOD_ANCHOR, PERIOD_DAYS } from '../config.js';

const DAY_MS = 86400000;
const MINUTE_MS = 60000;

export const TIME = { hour: '2-digit', minute: '2-digit', hour12: true };
export const DAY = { weekday: 'long', month: 'long', day: 'numeric' };
export const SHORT_DAY = { weekday: 'short', month: 'short', day: 'numeric' };

const FALLBACK_ZONES = [
  'America/Chicago', 'America/New_York', 'America/Denver', 'America/Phoenix',
  'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Mexico_City',
  'America/Bogota', 'America/Toronto', 'America/Sao_Paulo', 'Europe/London',
  'Europe/Lisbon', 'Europe/Paris', 'Europe/Berlin', 'Europe/Istanbul', 'Europe/Moscow',
  'Africa/Cairo', 'Africa/Lagos', 'Africa/Johannesburg', 'Africa/Nairobi',
  'Asia/Dubai', 'Asia/Riyadh', 'Asia/Karachi', 'Asia/Kolkata', 'Asia/Kathmandu',
  'Asia/Dhaka', 'Asia/Bangkok', 'Asia/Jakarta', 'Asia/Manila', 'Asia/Singapore',
  'Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Seoul', 'Asia/Tokyo', 'Australia/Perth',
  'Australia/Sydney', 'Pacific/Auckland', 'UTC'
];

const CITY_RENAMES = {
  Calcutta: 'Kolkata',
  Kiev: 'Kyiv',
  Saigon: 'Ho Chi Minh',
  Rangoon: 'Yangon',
  Katmandu: 'Kathmandu',
  Godthab: 'Nuuk'
};

export function round2(n) {
  const v = Number(n);
  return Number.isNaN(v) ? 0 : Math.round(v * 100) / 100;
}

export function ymdToUtc(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function utcToYmd(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isYmd(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && utcToYmd(ymdToUtc(s)) === s;
}

export function addDays(ymd, n) {
  return utcToYmd(ymdToUtc(ymd) + n * DAY_MS);
}

export function daysFrom(a, b) {
  return Math.round((ymdToUtc(b) - ymdToUtc(a)) / DAY_MS);
}

export function isWeekend(ymd) {
  const wd = new Date(ymdToUtc(ymd)).getUTCDay();
  return wd === 0 || wd === 6;
}

function datesBetween(start, end) {
  const out = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

export function weekdaysBetween(start, end) {
  return datesBetween(start, end).filter((d) => !isWeekend(d));
}

export function countWeekendDays(start, end) {
  return datesBetween(start, end).filter(isWeekend).length;
}

export function rangeFor(today, mode = 'period', offset = 0) {
  const len = mode === 'week' ? 7 : PERIOD_DAYS;
  const index = Math.floor(daysFrom(PERIOD_ANCHOR, today) / len) + offset;
  const start = addDays(PERIOD_ANCHOR, index * len);
  return { start, end: addDays(start, len - 1) };
}

export function formatIn(ms, tz, opts) {
  return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: tz }).format(new Date(ms));
}

export function zoneName(ms, tz) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'long' })
    .formatToParts(new Date(ms))
    .find((p) => p.type === 'timeZoneName');
  return part ? part.value : tz;
}

export function partsIn(ms, tz) {
  const p = {};
  new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric'
  })
    .formatToParts(new Date(ms))
    .forEach((x) => {
      p[x.type] = x.value;
    });
  return { y: +p.year, mo: +p.month - 1, d: +p.day, h: +p.hour % 24, mi: +p.minute };
}

export function offsetMin(ms, tz) {
  const p = partsIn(ms, tz);
  const wall = Date.UTC(p.y, p.mo, p.d, p.h, p.mi);
  return Math.round((wall - Math.floor(ms / MINUTE_MS) * MINUTE_MS) / MINUTE_MS);
}

export function wallToMs(y, mo, d, h, mi, tz) {
  const asUtc = Date.UTC(y, mo, d, h, mi);
  const guess = asUtc - offsetMin(asUtc, tz) * MINUTE_MS;
  return asUtc - offsetMin(guess, tz) * MINUTE_MS;
}

export function officeDate(ms) {
  const p = partsIn(ms, OFFICE_TZ);
  return utcToYmd(Date.UTC(p.y, p.mo, p.d));
}

export function officeTime(ms) {
  return formatIn(ms, OFFICE_TZ, TIME);
}

export function clockText(ms, tz) {
  const clock = { hour: 'numeric', minute: '2-digit', hour12: true };
  const local = formatIn(ms, tz, clock);
  if (offsetMin(ms, tz) === offsetMin(ms, OFFICE_TZ)) return local;
  return `${local} your time (${formatIn(ms, OFFICE_TZ, clock)} Houston time)`;
}

export function officeDayStart(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return wallToMs(y, m - 1, d, 0, 0, OFFICE_TZ);
}

export function officeInputToMs(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value || ''));
  return m ? wallToMs(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], OFFICE_TZ) : 0;
}

export function msToOfficeInput(ms) {
  const p = partsIn(ms, OFFICE_TZ);
  return new Date(Date.UTC(p.y, p.mo, p.d, p.h, p.mi)).toISOString().slice(0, 16);
}

export function niceDate(ymd, withYear = false) {
  const opts = { month: 'short', day: 'numeric' };
  if (withYear) opts.year = 'numeric';
  return formatIn(ymdToUtc(ymd), 'UTC', opts);
}

export function shortDate(ymd) {
  return formatIn(ymdToUtc(ymd), 'UTC', SHORT_DAY);
}

export function zoneWorks(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return Boolean(tz);
  } catch {
    return false;
  }
}

export function deviceZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

export function offsetText(min) {
  const a = Math.abs(min);
  const hh = String(Math.floor(a / 60)).padStart(2, '0');
  const mm = String(a % 60).padStart(2, '0');
  return `UTC${min < 0 ? '-' : '+'}${hh}:${mm}`;
}

export function zoneCity(tz) {
  const raw = tz.split('/').pop().replace(/_/g, ' ');
  return CITY_RENAMES[raw] || raw;
}

export function zoneLabel(tz, ms) {
  const city = tz === OFFICE_TZ ? 'Houston, Texas' : zoneCity(tz);
  return `${city} \u2014 ${offsetText(offsetMin(ms, tz))} (${zoneName(ms, tz)})`;
}

export function zoneOptions(ms, deviceTz) {
  let zones = [];
  try {
    zones = Intl.supportedValuesOf('timeZone').slice();
  } catch {
    zones = FALLBACK_ZONES.filter(zoneWorks);
  }
  if (!zones.includes(OFFICE_TZ)) zones.push(OFFICE_TZ);
  if (zoneWorks(deviceTz) && !zones.includes(deviceTz)) zones.push(deviceTz);
  return zones
    .map((tz) => ({ tz, offset: offsetMin(ms, tz), label: zoneLabel(tz, ms) }))
    .sort((a, b) => a.offset - b.offset || a.label.localeCompare(b.label));
}
