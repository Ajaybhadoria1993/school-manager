/**
 * History in the header of every page (docs/history.md): opens who changed what, for the page it is on. Read from the navigation's
 * contexts, not its hooks, so a page drawn without a navigator (a test) simply has no button.
 */
import React, { useContext } from 'react';
import {
  NavigationContext,
  NavigationRouteContext,
} from '@react-navigation/native';
import { useSession } from '@/core/session/sessionStore';
import { canOnSchool } from '@/core/utils/permissions';
import { GlassButton } from '@/shared/ui/GlassButton';
import { historyScopeOf, type HistoryScope } from '../scope';

/** Whether this person may see the school's history (the school admin, the principal, and whom the school lets). */
export function useMaySeeHistory(): boolean {
  const user = useSession(s => s.user);
  return !!user?.tenantId && canOnSchool(user, 'history.view');
}

export function HistoryButton({ scope }: { scope?: HistoryScope }) {
  const navigation = useContext(NavigationContext);
  const route = useContext(NavigationRouteContext);
  const allowed = useMaySeeHistory();
  if (!allowed || !navigation || !route) {
    return null;
  }
  const shown =
    scope ??
    historyScopeOf(
      route.name,
      route.params as Record<string, unknown> | undefined,
    );
  if (!shown) {
    return null;
  }
  return (
    <GlassButton
      icon="history"
      label="History"
      onPress={() =>
        (
          navigation as unknown as {
            navigate: (name: 'History', params: HistoryScope) => void;
          }
        ).navigate('History', shown)
      }
    />
  );
}
