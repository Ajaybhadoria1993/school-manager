/** A chat message that comes while the app is open is shown at the top of the screen (docs/chat.md > On the phone). */
import { AppState } from 'react-native';
import { navigationRef, openRoute, type RootRoutes } from '@/navigation/routes';
import { showBanner } from '@/shared/ui/banner';
import type { ChatMessage } from './model';

/** The conversation with this person is the page on the screen. */
export function isOpenNow(userId: string): boolean {
  const open = navigationRef.getCurrentRoute();
  const there = open?.params as RootRoutes['ChatThread'] | undefined;
  return open?.name === 'ChatThread' && there?.userId === userId;
}

/** Only for one that came to me; behind another app or closed, the phone rings by itself and a tap there opens it (usePush). */
export function announce(message: ChatMessage, me: string | undefined): void {
  if (
    message.fromId === me ||
    AppState.currentState !== 'active' ||
    !navigationRef.isReady() ||
    isOpenNow(message.fromId)
  ) {
    return;
  }
  const name = message.fromName ?? 'New message';
  showBanner({
    icon: 'chat',
    title: name,
    text: message.text,
    onPress: () =>
      openRoute(navigationRef, {
        name: 'ChatThread',
        params: { userId: message.fromId, name },
      }),
  });
}
