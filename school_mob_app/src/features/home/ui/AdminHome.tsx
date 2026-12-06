import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { todayInIndia } from '@/core/utils/dates';
import { canOnSchool } from '@/core/utils/permissions';
import { openPage, useRootNavigation } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import {
  Card,
  IconTile,
  ListRow,
  Note,
  Progress,
  SectionTitle,
  Stats,
  Tiles,
  type Shortcut,
} from '@/shared/ui/kit';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { homeApi } from '../api';
import { ATTENTION, type SchoolDashboard } from '../model';
import { EventRow } from './ComingUp';
import { HomeShell } from './HomeShell';

function Today({ data }: { data: SchoolDashboard }) {
  const { holiday, working, students } = data.attendance;
  if (holiday || !working) {
    return (
      <Note
        text={holiday ? `Holiday: ${holiday}` : 'No school today.'}
        tone="violet"
        icon="cal"
      />
    );
  }
  return (
    <Card style={{ gap: 8 }}>
      <Progress
        label="Attendance today"
        value={students.percent == null ? 'Not taken' : `${students.percent}%`}
        percent={students.percent ?? 0}
      />
      <AppText size={12} color={colors.muted}>
        {students.present + students.late} present · {students.absent} absent ·{' '}
        {students.classesTaken} of {students.classesTotal} classes marked
      </AppText>
    </Card>
  );
}

export function AdminHome({
  onProfile,
  onStudents,
  onAttendance,
}: {
  onProfile: () => void;
  onStudents: () => void;
  onAttendance: () => void;
}) {
  const user = useUser();
  const navigation = useRootNavigation();
  const soon = (title: string) => () => openPage(navigation, title);
  const date = todayInIndia();
  const query = useQuery({
    queryKey: queryKeys.dashboard(date),
    queryFn: () => homeApi.schoolDashboard(date),
  });

  const tiles: Shortcut[] = [
    ...(canOnSchool(user, 'attendance.view')
      ? [
          {
            label: 'Attendance',
            icon: 'usercheck',
            tone: 'blue',
            onPress: onAttendance,
          } as const,
        ]
      : []),
    ...(canOnSchool(user, 'staffleaves.view', 'timetable.edit')
      ? [
          {
            label: 'Leave',
            icon: 'swap',
            tone: 'amber',
            onPress: soon('Leave & arrangements'),
          } as const,
        ]
      : []),
    ...(canOnSchool(user, 'fees.collect', 'fees.manage')
      ? [
          {
            label: 'Collect fee',
            icon: 'rupee',
            tone: 'green',
            onPress: soon('Student fees'),
          } as const,
        ]
      : []),
    ...(canOnSchool(user, 'transport.view')
      ? [
          {
            label: 'Buses',
            icon: 'bus',
            tone: 'sky',
            onPress: soon('Live tracking'),
          } as const,
        ]
      : []),
  ];

  const data = query.data;

  return (
    <HomeShell onProfile={onProfile}>
      {query.isPending ? (
        <>
          <Skeleton height={88} />
          <Skeleton height={78} />
        </>
      ) : query.isError ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : data ? (
        <>
          <Today data={data} />
          <Stats
            items={[
              { value: data.students.total, label: 'Students' },
              {
                value: data.people.teachers,
                label: 'Teachers',
                tone: 'violet',
              },
              { value: data.people.staff, label: 'Staff', tone: 'sky' },
              { value: data.classes, label: 'Classes', tone: 'green' },
            ]}
          />
        </>
      ) : null}
      {tiles.length > 0 && <Tiles items={tiles} />}
      {canOnSchool(user, 'students.view') && (
        <ListRow
          lead={<IconTile icon="users" />}
          title="Students"
          sub="Lists and details"
          onPress={onStudents}
        />
      )}
      <ListRow
        lead={<IconTile icon="cal" tone="sky" />}
        title="Calendar"
        sub="Holidays and events"
        onPress={() => navigation.navigate('Calendar')}
      />
      {data && data.attention.length > 0 && (
        <>
          <SectionTitle title="Needs attention" />
          {data.attention.map(item => {
            const look = ATTENTION[item.kind];
            return look ? (
              <ListRow
                key={item.kind}
                lead={<IconTile icon={look.icon} tone={look.tone} />}
                title={look.words(item.count)}
                onPress={soon(look.page)}
              />
            ) : null;
          })}
        </>
      )}
      {data && data.upcoming.length > 0 && (
        <>
          <SectionTitle title="Coming up" />
          {data.upcoming.slice(0, 3).map(item => (
            <EventRow key={item.title + item.startDate} item={item} />
          ))}
        </>
      )}
    </HomeShell>
  );
}
