/**
 * Phone push (docs/notifications.md > Phone push), while someone is signed in: tell the server which phone this is, and open the
 * Notifications page when a push notification is tapped (the app was closed or in the background).
 */
import { useEffect } from 'react';
import {
  getInitialNotification,
  getMessaging,
  onNotificationOpenedApp,
} from '@react-native-firebase/messaging';
import { startPush } from '@/core/services/pushService';
import { useSession } from '@/core/session/sessionStore';
import { navigationRef } from './routes';

/** The page may not be ready the instant the app starts from a tap; try for about two seconds. */
function openNotifications(triesLeft = 8): void {
  if (!navigationRef.isReady()) {
    if (triesLeft > 0) {
      setTimeout(() => openNotifications(triesLeft - 1), 250);
    }
    return;
  }
  navigationRef.navigate('Notifications');
}

export function usePush() {
  const signedIn = useSession(s => s.status === 'signedIn');

  useEffect(() => {
    if (signedIn) {
      void startPush();
    }
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn) {
      return;
    }
    let messaging: ReturnType<typeof getMessaging>;
    try {
      messaging = getMessaging();
    } catch {
      return; // no Firebase on this phone
    }
    const stop = onNotificationOpenedApp(messaging, () => openNotifications());
    // The app was closed and this tap started it.
    void getInitialNotification(messaging)
      .then(message => {
        if (message) {
          openNotifications();
        }
      })
      .catch(() => undefined);
    return stop;
  }, [signedIn]);
}
