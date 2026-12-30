/** The locks of what is given once (docs/requests.md) for the signed-in person: one read of their own requests per screen, none for the admin. */
import { useCallback, useMemo } from 'react';
import { Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/core/session/sessionStore';
import { requestsApi } from './api';
import {
  decidesRequests,
  latestByTarget,
  lockStateOf,
  sureWords,
  targetKey,
  type ChangeTarget,
  type LockState,
} from './model';

export const MY_REQUESTS = ['requests', 'mine'] as const;

/** `needed`: false while nothing on the screen is given yet (no read then). */
export function useChangeLock(needed = true) {
  const user = useSession(s => s.user);
  const decides = decidesRequests(user);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: MY_REQUESTS,
    queryFn: requestsApi.mine,
    enabled: !!user && !decides && needed,
  });
  const latest = useMemo(() => latestByTarget(query.data ?? []), [query.data]);
  const stateOf = useCallback(
    (target: ChangeTarget, given: boolean): LockState =>
      lockStateOf(decides, given, latest.get(targetKey(target))),
    [decides, latest],
  );
  /** After a change that used up an accepted request. */
  const refresh = useCallback(() => {
    if (!decides) {
      void client.invalidateQueries({ queryKey: MY_REQUESTS });
    }
  }, [client, decides]);
  /** "Are you sure?" before giving something that is locked 15 minutes later; the admin is not asked. */
  const askSure = useCallback(
    (what: string, go: () => void, saving = false) => {
      if (decides) {
        go();
        return;
      }
      Alert.alert('Are you sure?', sureWords(what, saving), [
        { text: 'Check again', style: 'cancel' },
        { text: saving ? 'Yes, save' : 'Yes, upload', onPress: go },
      ]);
    },
    [decides],
  );
  return { decides, stateOf, refresh, askSure };
}
