import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { todayInIndia } from '@/core/utils/dates';
import { can } from '@/core/utils/permissions';
import { MyLeaveCards } from '@/features/leave/ui/MyLeaveHome';
import { myClassApi } from '@/features/myclass/api';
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
  // A class's day handed to me (2026-12-18): the card is there for that day, class teacher or not.
  const mine = useQuery({
    queryKey: queryKeys.myClass(''),
    queryFn: () => myClassApi.roster(null),
    enabled: !user.holdsClass,
  });
  const takes = user.holdsClass || !!mine.data?.given?.length;

  const tiles: Shortcut[] = [
    ...(takes
      ? [
          {
            label: 'Attendance',
            icon: 'usercheck',
            tone: 'blue',
            page: 'Class attendance',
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
            page: 'CW & Homework',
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
            page: 'Result',
            onPress: open('Result'),
          } as const,
        ]
      : []),
    {
      label: 'Leave',
      icon: 'file',
      tone: 'sky',
      page: 'My leave',
      onPress: open('My leave'),
    },
    {
      label: 'Feedback',
      icon: 'chat',
      tone: 'violet',
      page: 'Feedback',
      onPress: open('Feedback'),
    },
    ...(can(user, 'classwork.view')
      ? [
          {
            label: 'Syllabus & Target',
            icon: 'chart',
            tone: 'blue',
            page: 'Syllabus & Target',
            onPress: open('Syllabus & Target'),
          } as const,
        ]
      : []),
  ];

  return (
    <HomeShell onProfile={onProfile}>
      <MyDayCard who="teacher" />
      <Tiles items={tiles} />
      <MyLeaveCards />
      {can(user, 'timetable.view', 'timetable.edit') && (
        <>
          <SectionTitle
            title="Today's periods"
            link="My periods"
            onPress={onTimeTable}
          />
          <Periods date={todayInIndia()} />
        </>
      )}
      {can(user, 'calendar.view') && <ComingUp />}
    </HomeShell>
  );
}
