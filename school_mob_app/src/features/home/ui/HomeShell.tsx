/** What every home page shares: the greeting header, the bell and pull to refresh. */
import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession, useUser } from '@/core/session/sessionStore';
import { roleName } from '@/core/utils/permissions';
import { classPostLine, type MyClassLine } from '@/features/home/model';
import { useUnread } from '@/features/notifications/api';
import { read } from '@/features/pages/http';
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

  // A class teacher is told whose they are, under their name.
  const held = useQuery({
    queryKey: ['home', 'my-classes'],
    queryFn: () => read<{ items: MyClassLine[] }>('/classroom/my-classes'),
    enabled: user.role === 'teacher' && !!user.holdsClass,
  });
  const post = classPostLine(held.data?.items ?? []);

  const refresh = async () => {
    setRefreshing(true);
    await client.refetchQueries({ type: 'active' });
    setRefreshing(false);
  };

  return (
    <HomeScreen
      name={user.name}
      post={post}
      sub={[post ? '' : roleName(user), school].filter(Boolean).join(' · ')}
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
