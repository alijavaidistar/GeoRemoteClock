import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { officeDate } from '../src/lib/time.js';
import { compareWithSheet, describeResult, describeSheet, documentsFor, loadSheet, say, split } from './migrate.mjs';
import { planSync, useLiveIds } from './sync.mjs';

const PROJECT = 'geo-remote-clock';
const FILLED = ['employees', 'logins', 'balances', 'status', 'punches', 'leave'];
const go = process.argv.includes('--go');
const compareOnly = process.argv.includes('--compare');
const syncing = process.argv.includes('--sync');
const folder = process.env.IMPORT_DIR || 'import-data';
const baseFolder = process.env.IMPORT_BASE || join(folder, 'baseline');
const rehearsal = process.env.IMPORT_EMULATOR || '';

const require = createRequire(import.meta.url);

async function rehearsalStore() {
  const call = async (method, path, body, queryParams = {}) => {
    const url = new URL(path, rehearsal);
    Object.entries(queryParams).forEach(([k, v]) => url.searchParams.set(k, v));
    const answer = await fetch(url, {
      method,
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body)
    });
    if (!answer.ok) throw new Error(`${answer.status} ${(await answer.text()).slice(0, 200)}`);
    return { body: await answer.json() };
  };
  return { get: (path, { queryParams }) => call('GET', path, null, queryParams), post: (path, body) => call('POST', path, body) };
}

async function liveStore() {
  await require('firebase-tools').projects.list({ project: PROJECT });
  const { Client } = require('firebase-tools/lib/apiv2');
  return new Client({ urlPrefix: 'https://firestore.googleapis.com', auth: true });
}

let sheet = loadSheet(folder);
say(describeSheet(sheet));
if (sheet.problems.length) {
  say(['stopped: fix the rows above first']);
  process.exit(1);
}

const store = await (rehearsal ? rehearsalStore() : liveStore());
const database = `projects/${PROJECT}/databases/(default)/documents`;

function encode(value) {
  if (value === null) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  return { stringValue: value };
}

function plain(value) {
  if ('nullValue' in value) return null;
  if ('timestampValue' in value) return new Date(value.timestampValue).getTime();
  if ('integerValue' in value) return Number(value.integerValue);
  return Object.values(value)[0];
}

async function readAll(name) {
  const found = [];
  let pageToken;
  do {
    const queryParams = { pageSize: 300, ...(pageToken ? { pageToken } : {}) };
    const { body } = await store.get(`/v1/${database}/${name}`, { queryParams });
    (body.documents || []).forEach((d) => {
      const data = Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, plain(v)]));
      found.push({ ...data, id: d.name.split('/').pop(), updateTime: d.updateTime });
    });
    pageToken = body.nextPageToken;
  } while (pageToken);
  return found;
}

function fieldsOf(data) {
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, encode(v)]));
}

async function commit(writes) {
  let saved = 0;
  for (const part of split(writes, 400)) {
    await store.post(`/v1/${database}:commit`, { writes: part });
    saved += part.length;
    say([`saved ${saved} of ${writes.length}`]);
  }
}

async function compare(onlySheet = false) {
  const names = [...FILLED, 'admins'];
  const all = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await readAll(n)])));
  const admins = new Set(all.admins.map((a) => a.id));
  if (onlySheet) {
    const mine = new Set(sheet.employees.map((e) => e.id));
    const rows = new Set([...sheet.punches, ...sheet.leave].map((x) => x.id));
    all.employees = all.employees.filter((e) => mine.has(e.id));
    all.logins = all.logins.filter((l) => mine.has(l.employeeId));
    all.punches = all.punches.filter((p) => rows.has(p.id));
    all.leave = all.leave.filter((l) => rows.has(l.id));
  }
  const find = (name, id) => all[name].find((d) => d.id === id);
  const punches = all.punches.map((p) => ({ ...p, inMs: p.clockIn, outMs: p.clockOut || 0 }));
  const result = await compareWithSheet(sheet, {
    people: async () => all.employees.map((e) => ({ ...e, access: admins.has(e.email) ? 'admin' : 'employee' })),
    count: async (name) => all[name].length,
    punches: async (range) => punches.filter((p) => officeDate(p.inMs) >= range.start && officeDate(p.inMs) <= range.end),
    leave: async (range) => all.leave.filter((l) => l.date >= range.start && l.date <= range.end),
    balances: async (id) => find('balances', id) || {},
    openPunchId: async (id) => find('status', id)?.openPunchId ?? null,
    loginOwner: async (email) => find('logins', email)?.employeeId
  });
  say(describeResult(result));
  return result.wrong.length;
}

if (compareOnly) process.exit((await compare()) ? 1 : 0);

async function readLive() {
  const lists = await Promise.all([...FILLED, 'admins'].map(async (name) => [name, await readAll(name)]));
  return {
    people: lists.find(([name]) => name === 'employees')[1],
    documents: new Map(lists.flatMap(([name, docs]) => docs.map((d) => [`${name}/${d.id}`, d])))
  };
}

function describePlan(plan) {
  const count = (items) => {
    const byName = {};
    items.forEach(({ name }) => {
      byName[name] = (byName[name] || 0) + 1;
    });
    return Object.entries(byName).map(([k, n]) => `${n} ${k}`).join(', ') || 'nothing';
  };
  return [
    `to add: ${count(plan.add)}`,
    `to update: ${count(plan.update)}`,
    `to remove: ${count(plan.remove)}`,
    `kept as changed on the live site: ${plan.keptLive.length}`,
    ...plan.keptLive.slice(0, 20).map((x) => `  ${x}`),
    `changed on both sides, needs a decision: ${plan.conflicts.length}`,
    ...plan.conflicts.slice(0, 20).map((x) => `  ${x}`)
  ];
}

if (syncing) {
  if (!existsSync(join(baseFolder, 'punches.csv'))) {
    say(['stopped: there is no earlier export to compare with']);
    process.exit(1);
  }
  const before = await readLive();
  const joinLive = (loaded) => useLiveIds(loaded, before.people);
  const next = joinLive(sheet);
  sheet = next.sheet;
  const plan = planSync(documentsFor(joinLive(loadSheet(baseFolder)).sheet), documentsFor(sheet), before.documents);
  if (next.joined.length) say([`already added on the live site, punches go to them: ${next.joined.join(', ')}`]);
  say(describePlan(plan));
  if (plan.conflicts.length) {
    say(['stopped: nothing was changed. Decide on the lines above first']);
    process.exit(1);
  }
  if (!go) {
    say(['dry run only, nothing was saved. Add --go to bring in the changes']);
    process.exit(0);
  }
  const path = ({ name, id }) => `${database}/${name}/${id}`;
  await commit([
    ...plan.add.map((d) => ({ update: { name: path(d), fields: fieldsOf(d.data) }, currentDocument: { exists: false } })),
    ...plan.update.map((d) => ({
      update: { name: path(d), fields: fieldsOf(d.data) },
      updateMask: { fieldPaths: Object.keys(d.data) },
      currentDocument: { updateTime: d.updateTime }
    })),
    ...plan.remove.map((d) => ({ delete: path(d), currentDocument: { updateTime: d.updateTime } }))
  ]);
  const after = planSync(documentsFor(sheet), documentsFor(sheet), (await readLive()).documents);
  const left = after.add.length + after.update.length + after.remove.length + after.conflicts.length;
  say([`still missing after saving: ${left}`]);
  const wrong = await compare(true);
  if (!left) {
    mkdirSync(baseFolder, { recursive: true });
    ['employees', 'punches', 'people'].forEach((f) => cpSync(join(folder, `${f}.csv`), join(baseFolder, `${f}.csv`)));
    say(['this export is now the baseline for the next one']);
  }
  process.exit(left || (wrong && !plan.keptLive.length) ? 1 : 0);
}

const documents = documentsFor(sheet);
const counts = {};
documents.forEach(([name]) => {
  counts[name] = (counts[name] || 0) + 1;
});
say([`project ${PROJECT} | documents to add: ${documents.length} | ${Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(', ')}`]);

const existing = (await Promise.all(FILLED.map(async (name) => [name, (await readAll(name)).length]))).filter(([, n]) => n);
if (existing.length) {
  say([`stopped: the database already has ${existing.map(([k, n]) => `${n} ${k}`).join(', ')}. Nothing was changed`]);
  process.exit(1);
}
say(['the database has no staff data yet, so nothing can be overwritten']);

if (!go) {
  say(['dry run only, nothing was saved. Add --go to import']);
  process.exit(0);
}

await commit(
  documents.map(([name, id, data]) => ({
    update: { name: `${database}/${name}/${id}`, fields: fieldsOf(data) },
    currentDocument: { exists: false }
  }))
);
process.exit((await compare()) ? 1 : 0);
