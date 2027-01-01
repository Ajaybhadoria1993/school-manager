/** While someone is signed in: open pages read again when the school changes, and a chat message that comes is shown at the top of the screen. */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { queryClient } from '@/core/query/queryClient';
import { queryKeys } from '@/core/query/keys';
import { staleForAreas } from '@/core/realtime/liveData';
import { connectLive, disconnectLive } from '@/core/services/socketService';
import { useSession } from '@/core/session/sessionStore';
import { tokenStorage } from '@/core/session/tokenStorage';
import { maySubscribe } from '@/core/utils/permissions';
import { announce } from '@/features/chat/announce';
import { hideBanner } from '@/shared/ui/banner';

/** Saves that can change what the person may do, their name and role, or the school's name. */
const SESSION_AREAS = new Set([
  'permissions',
  'staff',
  'academics',
  'profile',
  'onboarding',
  'role-change',
  'tenants',
  // The subscription bars on the home page (a payment, a plan the super admin changed).
  'subscription',
  'plans',
]);

/**
 * A student added, made inactive or brought back can bring or take away the "new students to pay for" bar (the web: 2026-12-25). Only whoever pays
 * sees that bar, so only their phone reads the session again, not every phone of the school.
 */
const PAYER_AREAS = new Set(['students']);

export function useLiveUpdates() {
  const signedIn = useSession(s => s.status === 'signedIn');
  const mediumId = useSession(s => s.mediumId);

  useEffect(() => {
    if (!signedIn) {
      return;
    }
    const everything = () => void queryClient.invalidateQueries();
    const chatAgain = () =>
      void queryClient.invalidateQueries({ queryKey: queryKeys.chat });
    connectLive({
      onDataChanged: areas => {
        for (const key of staleForAreas(areas)) {
          void queryClient.invalidateQueries({ queryKey: [key] });
        }
        const { user, tenant } = useSession.getState();
        if (
          areas.some(area => SESSION_AREAS.has(area)) ||
          (user &&
            maySubscribe(user) &&
            !!tenant?.subscription &&
            areas.some(area => PAYER_AREAS.has(area)))
        ) {
          void useSession.getState().readAgain();
        }
      },
      onNotifications: () =>
        void queryClient.invalidateQueries({
          queryKey: queryKeys.notifications,
        }),
      onChatMessage: message => {
        chatAgain();
        announce(message, useSession.getState().user?.id);
      },
      onChat: chatAgain,
      onSessionEnded: reason => {
        void tokenStorage
          .delete()
          .then(() => useSession.getState().end(reason));
      },
      onReconnect: everything,
    });
    // Back from the background: what happened meanwhile is read again.
    const app = AppState.addEventListener('change', state => {
      if (state === 'active') {
        everything();
        void useSession.getState().readAgain();
      }
    });
    return () => {
      app.remove();
      disconnectLive();
      hideBanner();
    };
  }, [signedIn, mediumId]);
}
