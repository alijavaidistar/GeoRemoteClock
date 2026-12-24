import { MAX_BREAK_HOURS } from '../config.js';
import { round2 } from './time.js';

const MINUTE_MS = 60000;
const MAX_BREAK_MINUTES = MAX_BREAK_HOURS * 60;

export function gapText(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${String(rest).padStart(2, '0')} min` : ''}`;
}

function gapBefore(previous, session) {
  if (!previous?.outMs) return { kind: 'none', minutes: 0 };
  const minutes = Math.floor((session.inMs - previous.outMs) / MINUTE_MS);
  if (minutes < 1) return { kind: 'none', minutes: 0 };
  return { kind: minutes < MAX_BREAK_MINUTES ? 'break' : 'off', minutes };
}

export function groupByDay(sessions) {
  const days = new Map();
  sessions
    .slice()
    .sort((a, b) => a.inMs - b.inMs)
    .forEach((s) => {
      if (!days.has(s.date)) days.set(s.date, []);
      const list = days.get(s.date);
      list.push({ ...s, gap: gapBefore(list.at(-1), s) });
    });

  return [...days].map(([date, list]) => ({
    date,
    sessions: list,
    in: list[0].in,
    out: list.at(-1).out,
    open: list.some((s) => s.hours === null),
    hours: round2(list.reduce((n, s) => n + (s.hours || 0), 0)),
    breakMinutes: list.reduce((n, s) => n + (s.gap.kind === 'break' ? s.gap.minutes : 0), 0)
  }));
}
