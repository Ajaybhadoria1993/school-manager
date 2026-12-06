/** What every home page shares: the greeting header, the bell and pull to refresh. */
import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSession, useUser } from '@/core/session/sessionStore';
import { roleName } from '@/core/utils/permissions';
import { useUnread } from '@/features/notifications/api';
import { useRootNavigation } from '@/navigation/routes';
import { HomeScreen } from '@/shared/ui/Screen';

export function HomeShell({
  onProfile,
  children,
}: {
  onProfile: () => void;
  children: React.ReactNode;
}) {
  const user = useUser();
  const school = useSession(s => s.tenant?.name);
  const navigation = useRootNavigation();
  const client = useQueryClient();
  const unread = useUnread();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    await client.refetchQueries({ type: 'active' });
    setRefreshing(false);
  };

  return (
    <HomeScreen
      name={user.name}
      sub={[roleName(user), school].filter(Boolean).join(' · ')}
      unread={unread}
      onProfile={onProfile}
      onNotifications={() => navigation.navigate('Notifications')}
      refreshing={refreshing}
      onRefresh={() => void refresh()}
    >
      {children}
    </HomeScreen>
  );
}
