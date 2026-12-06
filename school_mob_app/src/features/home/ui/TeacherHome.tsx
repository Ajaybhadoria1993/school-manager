import React from 'react';
import { useUser } from '@/core/session/sessionStore';
import { todayInIndia } from '@/core/utils/dates';
import { can } from '@/core/utils/permissions';
import { openPage, useRootNavigation } from '@/navigation/routes';
import { SectionTitle, Tiles, type Shortcut } from '@/shared/ui/kit';
import { ComingUp } from './ComingUp';
import { HomeShell } from './HomeShell';
import { MyDayCard } from './MyDayCard';
import { Periods } from './Periods';

export function TeacherHome({
  onProfile,
  onTimeTable,
}: {
  onProfile: () => void;
  onTimeTable: () => void;
}) {
  const user = useUser();
  const navigation = useRootNavigation();
  const open = (title: string) => () => openPage(navigation, title);

  const tiles: Shortcut[] = [
    ...(user.holdsClass
      ? [
          {
            label: 'Attendance',
            icon: 'usercheck',
            tone: 'blue',
            onPress: open('Class attendance'),
          } as const,
        ]
      : []),
    ...(can(user, 'classwork.view')
      ? [
          {
            label: 'CW & HW',
            icon: 'book',
            tone: 'amber',
            onPress: open('CW & Homework'),
          } as const,
        ]
      : []),
    ...(can(user, 'exams.view')
      ? [
          {
            label: 'Marks',
            icon: 'award',
            tone: 'green',
            onPress: open('Result'),
          } as const,
        ]
      : []),
    {
      label: 'Leave',
      icon: 'file',
      tone: 'sky',
      onPress: open('My leave'),
    },
  ];

  return (
    <HomeShell onProfile={onProfile}>
      <MyDayCard who="teacher" />
      <Tiles items={tiles} />
      {can(user, 'timetable.view', 'timetable.edit') && (
        <>
          <SectionTitle
            title="Today's periods"
            link="Time table"
            onPress={onTimeTable}
          />
          <Periods date={todayInIndia()} />
        </>
      )}
      {can(user, 'calendar.view') && <ComingUp />}
    </HomeShell>
  );
}
