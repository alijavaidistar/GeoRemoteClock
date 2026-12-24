import { BACKUP_SIGN_IN_HOST, SITE_HOST } from '../config.js';

export function signInHost(hostname) {
  return hostname === SITE_HOST ? SITE_HOST : BACKUP_SIGN_IN_HOST;
}
