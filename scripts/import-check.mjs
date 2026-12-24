import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, setLogLevel, writeBatch } from 'firebase/firestore';
import { listPeople } from '../src/data/admin.js';
import { getBalances, listLeave } from '../src/data/leave.js';
import { getOpenPunch, listPunches } from '../src/data/punches.js';
import { compareWithSheet, describeResult, describeSheet, documentsFor, loadSheet, say, split } from './migrate.mjs';

setLogLevel('silent');
const ADMIN = 'import-check@geometris.com';
const sheet = loadSheet();
say(describeSheet(sheet));

const env = await initializeTestEnvironment({
  projectId: 'demo-geo-import',
  firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 }
});
await env.clearFirestore();
await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'admins', ADMIN), { name: 'Import check', level: 'super' }));

const db = env
  .authenticatedContext('import-check', {
    email: ADMIN,
    email_verified: true,
    firebase: { sign_in_provider: 'google.com', identities: {} }
  })
  .firestore();

await Promise.all(
  split(documentsFor(sheet), 200).map((part) => {
    const batch = writeBatch(db);
    part.forEach(([name, id, data]) => batch.set(doc(db, name, id), data));
    return batch.commit();
  })
);

const result = await compareWithSheet(sheet, {
  people: async () => (await listPeople(db)).filter((p) => p.registered),
  count: async (name) => (await getDocs(collection(db, name))).size,
  punches: (range) => listPunches(db, range),
  leave: (range) => listLeave(db, range),
  balances: (id) => getBalances(db, id),
  openPunchId: async (id) => (await getOpenPunch(db, id))?.id || null,
  loginOwner: async (email) => (await getDoc(doc(db, 'logins', email))).data()?.employeeId
});
say(describeResult(result));
await env.cleanup();
process.exit(result.wrong.length || sheet.problems.length ? 1 : 0);
