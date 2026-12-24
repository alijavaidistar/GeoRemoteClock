import { listLeave } from './leave.js';
import { listPunches } from './punches.js';

export async function readRange(db, { start, end, employeeId }) {
  const [punches, leave] = await Promise.all([
    listPunches(db, { start, end, employeeId }),
    listLeave(db, { start, end, employeeId })
  ]);
  return { punches, leave };
}
