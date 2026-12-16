/** While someone is signed in: open pages read again when the school changes. */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { queryClient } from '@/core/query/queryClient';
import { queryKeys } from '@/core/query/keys';
import { staleForAreas } from '@/core/realtime/liveData';
import { connectLive, disconnectLive } from '@/core/services/socketService';
import { useSession } from '@/core/session/sessionStore';
import { tokenStorage } from '@/core/session/tokenStorage';

export function useLiveUpdates() {
  const signedIn = useSession(s => s.status === 'signedIn');
  const mediumId = useSession(s => s.mediumId);

  useEffect(() => {
    if (!signedIn) {
      return;
    }
    const everything = () => void queryClient.invalidateQueries();
    connectLive({
      onDataChanged: areas => {
        for (const key of staleForAreas(areas)) {
          void queryClient.invalidateQueries({ queryKey: [key] });
        }
      },
      onNotifications: () =>
        void queryClient.invalidateQueries({
          queryKey: queryKeys.notifications,
        }),
      onChat: () => void queryClient.invalidateQueries({ queryKey: ['chat'] }),
      onSessionEnded: () => {
        void tokenStorage
          .delete()
          .then(() => useSession.getState().end('expired'));
      },
      onReconnect: everything,
    });
    // Back from the background: what happened meanwhile is read again.
    const app = AppState.addEventListener('change', state => {
      if (state === 'active') {
        everything();
        void useSession.getState().refreshFeatures();
      }
    });
    return () => {
      app.remove();
      disconnectLive();
    };
  }, [signedIn, mediumId]);
}
