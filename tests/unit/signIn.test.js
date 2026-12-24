import { expect, test } from 'vitest';
import { signInHost } from '../../src/lib/signIn.js';

test('the company address signs in through itself', () => {
  expect(signInHost('remote.geometris.com')).toBe('remote.geometris.com');
});

test('every other address keeps the Firebase sign-in route', () => {
  for (const host of ['geo-remote-clock.web.app', 'geo-remote-clock.firebaseapp.com', 'localhost', 'remote.geometris.com.evil.com', '']) {
    expect(signInHost(host)).toBe('geo-remote-clock.firebaseapp.com');
  }
});
