/** What every home page shares: the greeting header, the bell and pull to refresh. */
import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession, useUser } from '@/core/session/sessionStore';
import { roleName } from '@/core/utils/permissions';
import { classPostLine, type MyClassLine } from '@/features/home/model';
import { MyLeaveChip } from '@/features/leave/ui/MyLeaveHome';
import { SideSwitch } from '@/features/side/SideSwitch';
import { useSides } from '@/features/side/useSides';
import { useUnread } from '@/features/notifications/api';
import { read } from '@/features/pages/http';
import { useRootNavigation } from '@/navigation/routes';
import { HomeScreen } from '@/shared/ui/Screen';
import { RenewalBars } from './RenewalBars';

export function HomeShell({
  onProfile,
  children,
}: {
  onProfile: () => void;
  children: React.ReactNode;
}) {
  const user = useUser();
  const school = useSession(s => s.tenant?.name);
  const sides = useSides();
  const navigation = useRootNavigation();
  const client = useQueryClient();
  const unread = useUnread();
  const [refreshing, setRefreshing] = useState(false);

  // A class teacher is told whose they are, beside their name.
  const held = useQuery({
    queryKey: ['home', 'my-classes'],
    queryFn: () => read<{ items: MyClassLine[] }>('/classroom/my-classes'),
    enabled: user.role === 'teacher' && !!user.holdsClass,
  });
  const post = classPostLine(held.data?.items ?? []);

  const refresh = async () => {
    setRefreshing(true);
    // The session too: the subscription bars come from it (paid on the website meanwhile, a student added).
    await Promise.all([
      client.refetchQueries({ type: 'active' }),
      useSession.getState().readAgain(),
    ]);
    setRefreshing(false);
  };

  return (
    <HomeScreen
      name={user.name}
      post={post}
      role={user.role === 'school_admin' && !user.roleLabel ? 'Admin' : roleName(user)}
      school={school ?? ''}
      below={
        <>
          {sides ? <SideSwitch /> : null}
          <MyLeaveChip />
        </>
      }
      unread={unread}
      onProfile={onProfile}
      onNotifications={() => navigation.navigate('Notifications')}
      refreshing={refreshing}
      onRefresh={() => void refresh()}
    >
      <RenewalBars />
      {children}
    </HomeScreen>
  );
}
