import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { todayInIndia } from '@/core/utils/dates';
import { can } from '@/core/utils/permissions';
import { MyLeaveCards } from '@/features/leave/ui/MyLeaveHome';
import { menuEntry } from '@/features/more/menu';
import { myClassApi } from '@/features/myclass/api';
import { openPage, useRootNavigation } from '@/navigation/routes';
import { SectionTitle, Tiles, type Shortcut } from '@/shared/ui/kit';
import { ComingUp } from './ComingUp';
import { ExamPartsToday } from './ExamPartsToday';
import { HomeShell } from './HomeShell';
import { MyDayCard } from './MyDayCard';
import { Periods } from './Periods';

export function TeacherHome({
  onProfile,
  onTimeTable,
  onMore,
}: {
  onProfile: () => void;
  onTimeTable: () => void;
  onMore: () => void;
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

  /** Drawn as in More: one page has one name, picture and colour everywhere (2026-12-31, the owner). */
  const tile = (title: string): Shortcut => {
    const { label, icon, tone } = menuEntry(title);
    return { label, icon, tone, page: title, onPress: open(title) };
  };
  const classwork = can(user, 'classwork.view');
  const exams = can(user, 'exams.view');
  const tiles: Shortcut[] = [
    ...(takes ? [tile('Class attendance')] : []),
    ...(classwork ? [tile('CW & Homework')] : []),
    ...(exams ? [tile('Result')] : []),
    tile('My leave'),
    tile('Feedback'),
    ...(classwork ? [tile('Syllabus & Target')] : []),
    ...(exams ? [tile('My exams')] : []),
    { label: 'More', icon: 'grid', tone: 'sky', onPress: onMore },
  ];

  return (
    <HomeShell onProfile={onProfile}>
      <MyDayCard who="teacher" />
      <Tiles items={tiles} />
      {exams && <ExamPartsToday />}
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
