/**
 * Secrets go to the Android Keystore / iOS Keychain, one "service" per key.
 * `deleteAll()` removes every service under this app's prefix.
 */
import * as Keychain from 'react-native-keychain';

const PREFIX = 'com.edushiksha.school.';

const service = (key: string) => PREFIX + key;

export const secureStorage = {
  async read(key: string): Promise<string | null> {
    try {
      const res = await Keychain.getGenericPassword({ service: service(key) });
      return res ? res.password : null;
    } catch {
      return null;
    }
  },
  async write(key: string, value: string): Promise<void> {
    await Keychain.setGenericPassword(key, value, {
      service: service(key),
      // iOS: never restored to another device from a backup.
      accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  },
  async delete(key: string): Promise<void> {
    try {
      await Keychain.resetGenericPassword({ service: service(key) });
    } catch {
      // Nothing stored under it.
    }
  },
  async deleteAll(): Promise<void> {
    let services: string[] = [];
    try {
      services = await Keychain.getAllGenericPasswordServices();
    } catch {
      return;
    }
    for (const name of services) {
      if (name.startsWith(PREFIX)) {
        await secureStorage.delete(name.slice(PREFIX.length));
      }
    }
  },
};
