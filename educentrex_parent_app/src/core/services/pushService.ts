/**
 * Phone push (docs/notifications.md > Phone push). After sign-in the app asks the phone for permission and for its Firebase token, and tells
 * the server (`/notifications/devices`); the server then rings this phone for every line of the person's bell, also while the app is closed.
 * Signing out removes the phone from the server, so it never rings for the next person on it.
 *
 * Push is a convenience: nothing here may break the app (no Google services on the phone, no permission, no network).
 */
import { PermissionsAndroid, Platform } from 'react-native';
import {
  AuthorizationStatus,
  deleteToken,
  getMessaging,
  getToken,
  hasPermission,
  onTokenRefresh,
} from '@react-native-firebase/messaging';
import { authedApi } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';

const APP = 'parent';

/** The token this phone gave the server in this sign-in, to remove it on sign-out. */
let current: string | null = null;
let stopWatching: (() => void) | null = null;

/** From Android 13 the app has to ask before it may show a notification. */
async function allowed(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) {
    return true;
  }
  const answer = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );
  return answer === PermissionsAndroid.RESULTS.GRANTED;
}

/** The app's notifications are switched off in this phone's settings, or were never allowed. */
export async function pushIsOff(): Promise<boolean> {
  try {
    return (
      (await hasPermission(getMessaging())) === AuthorizationStatus.DENIED
    );
  } catch {
    return false; // no Firebase on this phone: nothing to switch on
  }
}

const tell = (token: string) =>
  authedApi.post(ApiEndpoints.registerDevice, { token, app: APP });

/** Signed in: ask the phone's permission and token, and tell the server. Safe to call again (every start of the app does). */
export async function startPush(): Promise<void> {
  try {
    if (!(await allowed())) {
      return;
    }
    const messaging = getMessaging();
    const token = await getToken(messaging);
    current = token;
    await tell(token);
    stopWatching?.();
    // Firebase changes the token now and then; the server must hear of the new one.
    stopWatching = onTokenRefresh(messaging, fresh => {
      current = fresh;
      void tell(fresh).catch(() => undefined);
    });
  } catch {
    // No push on this phone; the bell inside the app still works.
  }
}

/**
 * Signed out. `told`: the server can still be asked to forget this phone (a sign-out the person did); false when the session is already
 * over (the server said so), where the phone's token is just thrown away so nothing more rings on it.
 */
export async function stopPush(told: boolean): Promise<void> {
  stopWatching?.();
  stopWatching = null;
  const token = current;
  current = null;
  try {
    if (told && token) {
      await authedApi.post(ApiEndpoints.removeDevice, { token });
    }
  } catch {
    // The server drops a token that Firebase says is gone, so this is not worth stopping the sign-out for.
  }
  try {
    await deleteToken(getMessaging());
  } catch {
    // Nothing to forget.
  }
}
