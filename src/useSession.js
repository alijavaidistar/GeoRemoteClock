import {
  GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut
} from 'firebase/auth';
import { useCallback, useEffect, useState } from 'react';
import { COMPANY_DOMAIN } from './config.js';
import { watchProfile } from './data/session.js';
import { auth, db, usingEmulators } from './firebase.js';

const SIGN_IN_ERRORS = {
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
  'auth/network-request-failed': 'Could not reach Google. Check your internet and try again.',
  'auth/unauthorized-domain': 'This web address is not allowed to sign in yet. Ask an admin.'
};

const LOAD_LIMIT_MS = 12000;
const LOAD_FAILED = 'Could not load your account. Check your internet and try again.';

const QUIET_ERRORS = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'];

export function useSession() {
  const [state, setState] = useState({ status: 'loading', message: '' });

  useEffect(() => {
    let stopWatching = () => {};

    const stopAuth = onAuthStateChanged(auth, async (user) => {
      stopWatching();
      stopWatching = () => {};
      if (!user) {
        setState((s) => ({ status: 'signedOut', message: s.message }));
        return;
      }
      const email = (user.email || '').toLowerCase();
      if (!email.endsWith(`@${COMPANY_DOMAIN}`)) {
        setState({ status: 'signedOut', message: `Only @${COMPANY_DOMAIN} accounts can sign in.` });
        await signOut(auth);
        return;
      }
      setState({ status: 'loading', message: '' });
      const failed = () => setState({ status: 'failed', message: LOAD_FAILED });
      const timer = setTimeout(failed, LOAD_LIMIT_MS);
      const stop = watchProfile(
        db,
        email,
        (profile) => {
          clearTimeout(timer);
          setState({ status: 'ready', message: '', profile: { ...profile, displayName: user.displayName || '' } });
        },
        () => {
          clearTimeout(timer);
          failed();
        }
      );
      stopWatching = () => {
        clearTimeout(timer);
        stop();
      };
    });

    return () => {
      stopWatching();
      stopAuth();
    };
  }, []);

  const signIn = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ hd: COMPANY_DOMAIN, prompt: 'select_account' });
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      if (QUIET_ERRORS.includes(err.code)) return;
      setState({
        status: 'signedOut',
        message: SIGN_IN_ERRORS[err.code] || `Sign-in did not work. Use your @${COMPANY_DOMAIN} account.`
      });
    }
  }, []);

  const signInLocally = useCallback(async (email) => {
    if (!usingEmulators) return;
    const claims = { sub: email, email, email_verified: true };
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify(claims)));
  }, []);

  const leave = useCallback(() => {
    setState({ status: 'signedOut', message: '' });
    return signOut(auth);
  }, []);

  return { ...state, signIn, signInLocally, signOut: leave };
}
