/**
 * iOS keeps Keychain data after an uninstall while AsyncStorage is wiped: a
 * missing marker means a fresh install, so old secrets are cleared first.
 */
import { prefs } from '@/core/storage/prefs';
import { secureStorage } from '@/core/storage/secureStorage';

const KEY = 'install_marker_v1';

export async function runFreshInstallGuard(): Promise<void> {
  try {
    if ((await prefs.getBool(KEY)) === true) {
      return;
    }
    await secureStorage.deleteAll();
    await prefs.setBool(KEY, true);
  } catch (e) {
    if (__DEV__) {
      console.log('[FreshInstallGuard] failed:', e);
    }
  }
}
