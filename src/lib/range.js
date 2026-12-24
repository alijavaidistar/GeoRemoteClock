import { KEEP_CURRENT_MS, KEEP_PAST_MS } from '../config.js';
import { officeDate } from './time.js';

export const rangeKey = ({ start, end }) => `${start}_${end}`;

export const keepFor = (range, today) => (range.end < today ? KEEP_PAST_MS : KEEP_CURRENT_MS);

export const isInside = (range, outer) => range.start >= outer.start && range.end <= outer.end;

export function cutTo(range, { punches, leave }) {
  const has = (date) => date >= range.start && date <= range.end;
  return {
    punches: punches.filter((p) => has(officeDate(p.inMs))),
    leave: leave.filter((l) => has(l.date))
  };
}

export function withPerson(all, employeeId, own) {
  const others = (items) => items.filter((x) => x.employeeId !== employeeId);
  return {
    punches: [...others(all.punches), ...own.punches],
    leave: [...others(all.leave), ...own.leave]
  };
}
