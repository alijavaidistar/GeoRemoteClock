import { doc, getDoc } from 'firebase/firestore';

export async function loadProfile(db, email) {
  const key = email.toLowerCase();
  const [admin, login] = await Promise.all([
    getDoc(doc(db, 'admins', key)),
    getDoc(doc(db, 'logins', key))
  ]);

  let employee = null;
  if (login.exists() && login.data().active) {
    const snap = await getDoc(doc(db, 'employees', login.data().employeeId));
    if (snap.exists()) employee = { id: snap.id, name: snap.data().name };
  }

  return { email: key, isAdmin: admin.exists(), employee };
}
