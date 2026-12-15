import React from 'react';
import { useUser } from '@/core/session/sessionStore';
import { can } from '@/core/utils/permissions';
import { allowedForYou } from '@/features/more/menu';
import { MyTripCard } from '@/features/trip/ui/MyTripCard';
import { openPage, useRootNavigation } from '@/navigation/routes';
import {
  IconTile,
  ListRow,
  SectionTitle,
  Tiles,
  type Shortcut,
} from '@/shared/ui/kit';
import { ComingUp } from './ComingUp';
import { HomeShell } from './HomeShell';
import { MyDayCard } from './MyDayCard';

export function StaffHome({
  onProfile,
  onLeave,
}: {
  onProfile: () => void;
  onLeave: () => void;
}) {
  const user = useUser();
  const navigation = useRootNavigation();
  const open = (title: string) => () => openPage(navigation, title);
  const allowed = allowedForYou(user);

  const tiles: Shortcut[] = [
    { label: 'My leave', icon: 'file', tone: 'sky', onPress: onLeave },
    {
      label: 'Letters',
      icon: 'mail',
      tone: 'violet',
      onPress: open('My letters'),
    },
    {
      label: 'Documents',
      icon: 'folder',
      tone: 'green',
      onPress: open('My documents'),
    },
    {
      label: 'Calendar',
      icon: 'cal',
      tone: 'amber',
      onPress: () => navigation.navigate('Calendar'),
    },
  ];

  return (
    <HomeShell onProfile={onProfile}>
      <MyTripCard />
      <MyDayCard who="staff" />
      <Tiles items={tiles} />
      {allowed.length > 0 && (
        <>
          <SectionTitle title="Allowed for you" />
          {allowed.map(entry => (
            <ListRow
              key={entry.title}
              lead={<IconTile icon={entry.icon} tone={entry.tone} />}
              title={entry.title}
              onPress={open(entry.title)}
            />
          ))}
        </>
      )}
      {can(user, 'calendar.view') && <ComingUp />}
    </HomeShell>
  );
}
