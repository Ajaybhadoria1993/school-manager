/** Small non-secret settings (AsyncStorage). Never a token or a password. */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const prefs = {
  getString: (key: string) => AsyncStorage.getItem(key),
  setString: (key: string, value: string) => AsyncStorage.setItem(key, value),
  async getBool(key: string): Promise<boolean | null> {
    const value = await AsyncStorage.getItem(key);
    return value == null ? null : value === 'true';
  },
  setBool: (key: string, value: boolean) =>
    AsyncStorage.setItem(key, String(value)),
  remove: (key: string) => AsyncStorage.removeItem(key),
};
