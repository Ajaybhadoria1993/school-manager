/** The teachers of a class I hold a post in: which subjects each takes, and whether they came on the day. */
import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { initialsOf, todayInIndia } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { Avatar } from '@/features/students/ui/Avatar';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { DayStepper } from '@/shared/ui/DayStepper';
import { ListRow, Note, Pill, SectionTitle } from '@/shared/ui/kit';
import { dayRange } from '@/features/pages/format';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { myClassApi } from '../api';
import {
  AWAY_TODAY,
  TEACHER_STATUS,
  teacherLine,
  unitKey,
  type MyClassRef,
} from '../model';

export function TeachersView({ unit }: { unit: MyClassRef }) {
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const navigation = useRootNavigation();
  const query = useQuery({
    queryKey: ['myclass', 'teachers', unit.classId, unit.sectionId, date],
    queryFn: () => myClassApi.teachers(unit, date),
  });
  const day = query.data;
  // Today and the days ahead: asked once for all my classes, so the day arrows do not ask again.
  const away = useQuery({
    queryKey: ['myclass', 'away'],
    queryFn: () => myClassApi.away(),
  });
  const awayHere = (
    away.data?.find(a => unitKey(a) === unitKey(unit))?.teachers ?? []
  ).filter(t => t.today || t.leaves.length > 0);
  return (
    <>
      <DayStepper date={date} today={today} onChange={setDate} />
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !day ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          {day.holiday && (
            <Note text={`Holiday: ${day.holiday.title}`} tone="sky" />
          )}
          {day.teachers.length === 0 ? (
            <EmptyCard
              icon="users"
              text="No teacher is given to this class yet."
            />
          ) : (
            day.teachers.map(t => {
              const look = TEACHER_STATUS[t.status];
              return (
                <ListRow
                  key={t.teacherId}
                  lead={<Avatar text={initialsOf(t.name)} />}
                  title={t.name}
                  sub={teacherLine(t)}
                  right={<Pill text={look.label} tone={look.tone} />}
                />
              );
            })
          )}
          {awayHere.length > 0 && (
            <>
              <SectionTitle title="Away and leave ahead" />
              {awayHere.map(t => (
                <ListRow
                  key={t.teacherId}
                  lead={<Avatar text={initialsOf(t.name)} />}
                  title={t.name}
                  sub={[
                    t.subjects.join(', '),
                    ...(t.today?.periods.map(
                      p =>
                        `${p.subjectName} ${
                          p.substitute ? `→ ${p.substitute}` : ': nobody put in'
                        }`,
                    ) ?? []),
                    ...t.leaves.map(
                      l =>
                        `Leave ${dayRange(l.fromDate, l.toDate)} (${
                          l.status === 'approved' ? 'approved' : 'waiting'
                        })`,
                    ),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  right={
                    t.today ? (
                      <Pill text={AWAY_TODAY[t.today.status]} tone="red" />
                    ) : (
                      <Pill text="Leave ahead" tone="amber" />
                    )
                  }
                />
              ))}
            </>
          )}
          <AppText size={12} color={colors.muted} style={styles.hint}>
            {
              'What each teacher taught and gave as homework is in CW & Homework, under My class.'
            }
          </AppText>
          <AppButton
            title="See what they taught"
            icon="book"
            ghost
            onPress={() => navigation.navigate('Classwork')}
          />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({ hint: { paddingHorizontal: 2 } });
