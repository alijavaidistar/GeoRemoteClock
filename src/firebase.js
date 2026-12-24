import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { signInHost } from './lib/signIn.js';

export const usingEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';

const firebaseConfig = {
  apiKey: 'AIzaSyBaW1aV4BAwwRKlYkctgd-gky3A26xFqLI',
  authDomain: signInHost(window.location.hostname),
  projectId: 'geo-remote-clock',
  storageBucket: 'geo-remote-clock.firebasestorage.app',
  messagingSenderId: '690059490605',
  appId: '1:690059490605:web:97637c3a9ef59dc0454fa4'
};

const app = initializeApp(
  usingEmulators ? { ...firebaseConfig, projectId: 'demo-geo-remote-clock' } : firebaseConfig
);

export const auth = getAuth(app);
export const db = getFirestore(app);

if (usingEmulators) {
  const { hostname, origin, port } = window.location;
  connectAuthEmulator(auth, origin, { disableWarnings: true });
  connectFirestoreEmulator(db, hostname, Number(port));
}
