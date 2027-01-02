/**
 * A tap on a push notification (the phone rang while the app was closed or in the background) opens the page the line is about, as a tap
 * on the line in the bell does (NotificationsScreen); a chat message opens the conversation. Mounted while signed in.
 */
import { useEffect } from 'react';
import { StackActions } from '@react-navigation/native';
import {
  getInitialNotification,
  getMessaging,
  onNotificationOpenedApp,
} from '@react-native-firebase/messaging';
import { isOpenNow } from '@/features/chat/announce';
import { useChosenChild } from '@/features/child/store';
import { navigationRef, useTab } from '@/navigation/routes';
import { targetOf } from './open';

interface PushData {
  kind?: string;
  childId?: string;
  /** Who wrote it, for a chat message. */
  fromId?: string;
  fromName?: string;
}

/** The conversation with the one who wrote, unless it is the page that is open already. */
function openChat(userId: string, name = 'Chat'): void {
  if (isOpenNow(userId)) {
    return;
  }
  navigationRef.dispatch(StackActions.popToTop());
  navigationRef.navigate('ChatThread', { userId, name });
}

/** The page may not be ready the instant the app starts from a tap; try for about two seconds. */
export function openPage(data: PushData, triesLeft = 8): void {
  if (!navigationRef.isReady()) {
    if (triesLeft > 0) {
      setTimeout(() => openPage(data, triesLeft - 1), 250);
    }
    return;
  }
  if (data.kind === 'chat.message' && data.fromId) {
    openChat(data.fromId, data.fromName);
    return;
  }
  const target = data.kind ? targetOf(data.kind) : null;
  if (data.childId) {
    useChosenChild.getState().choose(data.childId);
  }
  navigationRef.dispatch(StackActions.popToTop());
  if (!target) {
    navigationRef.navigate('Notifications');
  } else if ('tab' in target) {
    useTab.getState().open(target.tab);
  } else {
    navigationRef.navigate(target.page);
  }
}

export function usePushTaps(on: boolean): void {
  useEffect(() => {
    if (!on) {
      return;
    }
    let messaging: ReturnType<typeof getMessaging>;
    try {
      messaging = getMessaging();
    } catch {
      return; // no Firebase on this phone
    }
    const stop = onNotificationOpenedApp(messaging, message =>
      openPage((message.data ?? {}) as PushData),
    );
    // The app was closed and this tap started it.
    void getInitialNotification(messaging)
      .then(message => {
        if (message) {
          openPage((message.data ?? {}) as PushData);
        }
      })
      .catch(() => undefined);
    return stop;
  }, [on]);
}
