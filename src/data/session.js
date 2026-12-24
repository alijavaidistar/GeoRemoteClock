import { doc, getDoc, onSnapshot } from 'firebase/firestore';

async function profileFrom(db, email, admin, login) {
  let employee = null;
  if (login.exists() && login.data().active) {
    const snap = await getDoc(doc(db, 'employees', login.data().employeeId));
    if (snap.exists()) employee = { id: snap.id, name: snap.data().name, jobRole: snap.data().jobRole || '' };
  }
  return { email, isAdmin: admin.exists(), isSuper: admin.data()?.level === 'super', employee };
}

function accessDocs(db, email) {
  return [doc(db, 'admins', email), doc(db, 'logins', email)];
}

export async function loadProfile(db, address) {
  const email = address.toLowerCase();
  const [admin, login] = await Promise.all(accessDocs(db, email).map((ref) => getDoc(ref)));
  return profileFrom(db, email, admin, login);
}

export function watchProfile(db, address, onProfile, onError) {
  const email = address.toLowerCase();
  const latest = [null, null];
  let turn = 0;

  async function update() {
    if (!latest[0] || !latest[1]) return;
    const mine = ++turn;
    try {
      const profile = await profileFrom(db, email, latest[0], latest[1]);
      if (mine === turn) onProfile(profile);
    } catch (err) {
      if (mine === turn) onError(err);
    }
  }

  const stops = accessDocs(db, email).map((ref, i) =>
    onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.metadata.fromCache) return;
        latest[i] = snap;
        update();
      },
      onError
    )
  );

  return () => {
    turn = -1;
    stops.forEach((stop) => stop());
  };
}
