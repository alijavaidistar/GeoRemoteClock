import { slug } from './sheet.mjs';

const TIMES_WE_IGNORE = new Set(['createdAt', 'updatedAt', 'bookedAt', 'addedAt']);

function comparable(data, keys) {
  const picked = (keys || Object.keys(data)).filter((k) => !TIMES_WE_IGNORE.has(k)).sort();
  return JSON.stringify(picked.map((k) => [k, data[k] instanceof Date ? data[k].getTime() : data[k] ?? null]));
}

export function useLiveIds(sheet, livePeople) {
  const renamed = new Map();
  sheet.employees
    .filter((e) => !livePeople.some((p) => p.id === e.id))
    .forEach((e) => {
      const match = livePeople.find((p) => p.email === e.email) || livePeople.find((p) => slug(p.name) === e.id);
      if (match) renamed.set(e.id, match);
    });
  if (!renamed.size) return { sheet, joined: [] };

  const idOf = (id) => renamed.get(id)?.id || id;
  const move = (item) => ({
    ...item,
    id: item.date ? `${idOf(item.employeeId)}_${item.date}` : item.id,
    employeeId: idOf(item.employeeId)
  });
  return {
    joined: [...renamed.values()].map((p) => p.name),
    sheet: {
      ...sheet,
      employees: sheet.employees.map((e) => {
        const live = renamed.get(e.id);
        return live ? { ...e, id: live.id, name: live.name, email: live.email, jobRole: live.jobRole, active: live.active } : e;
      }),
      punches: sheet.punches.map(move),
      leave: sheet.leave.map(move),
      openShifts: new Map([...sheet.openShifts].map(([id, punch]) => [idOf(id), punch]))
    }
  };
}

export function planSync(baseDocs, nextDocs, live) {
  const index = (docs) => new Map(docs.map(([name, id, data]) => [`${name}/${id}`, { name, id, data }]));
  const base = index(baseDocs);
  const next = index(nextDocs);
  const plan = { add: [], update: [], remove: [], keptLive: [], conflicts: [] };

  next.forEach((want, path) => {
    const now = live.get(path);
    const before = base.get(path);
    const keys = Object.keys(want.data);
    if (!now) {
      if (before && comparable(before.data) === comparable(want.data)) plan.keptLive.push(`${path} was removed on the live site`);
      else if (before) plan.conflicts.push(`${path} changed in the sheet but was removed on the live site`);
      else plan.add.push(want);
      return;
    }
    if (comparable(now, keys) === comparable(want.data, keys)) return;
    if (!before) {
      plan.conflicts.push(`${path} is new in the sheet but already different on the live site`);
      return;
    }
    if (comparable(now, keys) === comparable(before.data, keys)) plan.update.push({ ...want, updateTime: now.updateTime });
    else if (comparable(want.data, keys) === comparable(before.data, keys)) plan.keptLive.push(`${path} was changed on the live site`);
    else plan.conflicts.push(`${path} changed in the sheet and on the live site`);
  });

  base.forEach((before, path) => {
    if (next.has(path)) return;
    const now = live.get(path);
    if (!now) return;
    if (comparable(now, Object.keys(before.data)) === comparable(before.data)) {
      plan.remove.push({ name: before.name, id: before.id, updateTime: now.updateTime });
    } else plan.conflicts.push(`${path} was removed from the sheet but changed on the live site`);
  });

  return plan;
}
