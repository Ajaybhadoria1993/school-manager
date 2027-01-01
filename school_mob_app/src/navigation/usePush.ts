/**
 * Phone push (docs/notifications.md > Phone push), while someone is signed in: tell the server which phone this is, and when a push
 * notification is tapped (the app was closed or in the background) open the page it is about; one with no page opens the Notifications page.
 * A chat message opens the conversation with the one who wrote it (docs/chat.md).
 */
import { useEffect } from 'react';
import {
  getInitialNotification,
  getMessaging,
  onNotificationOpenedApp,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { authedApi } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { queryClient } from '@/core/query/queryClient';
import { queryKeys } from '@/core/query/keys';
import { startPush } from '@/core/services/pushService';
import { useSession } from '@/core/session/sessionStore';
import { isOpenNow } from '@/features/chat/announce';
import { targetOf } from '@/features/notifications/open';
import { navigationRef, openRoute } from './routes';

/** It was read by opening its page, so the bell no longer counts it. Nothing is said when that cannot be told to the server. */
function markRead(id: string): void {
  void authedApi
    .post(ApiEndpoints.readNotification(id))
    .then(() =>
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
    )
    .catch(() => undefined);
}

/** The page may not be ready the instant the app starts from a tap; try for about two seconds. */
export function openPushed(message: RemoteMessage, triesLeft = 8): void {
  if (!navigationRef.isReady()) {
    if (triesLeft > 0) {
      setTimeout(() => openPushed(message, triesLeft - 1), 250);
    }
    return;
  }
  const word = (key: string) => {
    const value = message.data?.[key];
    return typeof value === 'string' ? value : undefined;
  };
  const from = word('fromId');
  if (word('kind') === 'chat.message' && from) {
    if (!isOpenNow(from)) {
      openRoute(navigationRef, {
        name: 'ChatThread',
        params: { userId: from, name: word('fromName') ?? 'Chat' },
      });
    }
    return;
  }
  const { user } = useSession.getState();
  const target =
    user &&
    targetOf(
      {
        kind: word('kind'),
        link: word('link'),
        title: message.notification?.title,
        body: message.notification?.body,
        createdAt: message.sentTime
          ? new Date(message.sentTime).toISOString()
          : undefined,
      },
      user,
    );
  if (!target) {
    navigationRef.navigate('Notifications');
    return;
  }
  openRoute(navigationRef, target);
  const id = word('id');
  if (id) {
    markRead(id);
  }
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
    const stop = onNotificationOpenedApp(messaging, message =>
      openPushed(message),
    );
    // The app was closed and this tap started it.
    void getInitialNotification(messaging)
      .then(message => {
        if (message) {
          openPushed(message);
        }
      })
      .catch(() => undefined);
    return stop;
  }, [signedIn]);
}
