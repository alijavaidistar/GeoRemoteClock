import { createRequire } from 'node:module';
import { officeDate } from '../src/lib/time.js';
import { compareWithSheet, describeResult, describeSheet, documentsFor, loadSheet, say, split } from './migrate.mjs';

const PROJECT = 'geo-remote-clock';
const FILLED = ['employees', 'logins', 'balances', 'status', 'punches', 'leave'];
const go = process.argv.includes('--go');
const compareOnly = process.argv.includes('--compare');

const require = createRequire(import.meta.url);
const tools = require('firebase-tools');
const { Client } = require('firebase-tools/lib/apiv2');

const sheet = loadSheet();
say(describeSheet(sheet));
if (sheet.problems.length) {
  say(['stopped: fix the rows above first']);
  process.exit(1);
}

await tools.projects.list({ project: PROJECT });
const store = new Client({ urlPrefix: 'https://firestore.googleapis.com', auth: true });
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
      found.push({ id: d.name.split('/').pop(), ...data });
    });
    pageToken = body.nextPageToken;
  } while (pageToken);
  return found;
}

async function compare() {
  const names = [...FILLED, 'admins'];
  const all = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await readAll(n)])));
  const admins = new Set(all.admins.map((a) => a.id));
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

let saved = 0;
for (const part of split(documents, 400)) {
  await store.post(`/v1/${database}:commit`, {
    writes: part.map(([name, id, data]) => ({
      update: {
        name: `${database}/${name}/${id}`,
        fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, encode(v)]))
      },
      currentDocument: { exists: false }
    }))
  });
  saved += part.length;
  say([`saved ${saved} of ${documents.length}`]);
}
process.exit((await compare()) ? 1 : 0);
