/** News of the school that comes while the app is open ("Asha was absent") is shown at the top of the screen: the phone itself then shows nothing. */
import { AppState } from 'react-native';
import type { NotificationItem } from '@/features/child/types';
import { navigationRef } from '@/navigation/routes';
import { showBanner } from '@/shared/ui/banner';
import { openPage } from './usePushTaps';

/** Behind another app or closed, the phone rings by itself; on the Notifications page the line is there already. */
export function announceNews(item: NotificationItem): void {
  if (
    AppState.currentState !== 'active' ||
    !navigationRef.isReady() ||
    navigationRef.getCurrentRoute()?.name === 'Notifications'
  ) {
    return;
  }
  showBanner({
    icon: 'bell',
    title: item.title,
    text: item.body ?? '',
    onPress: () =>
      openPage({ kind: item.kind, childId: item.childId ?? undefined }),
  });
}
