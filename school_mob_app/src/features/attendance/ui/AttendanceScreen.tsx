/** Student attendance for the school: one day, every class. Looked at here; the class teacher takes it. */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { colors, tones } from '@/core/theme/theme';
import { todayInIndia } from '@/core/utils/dates';
import { studentsApi } from '@/features/students/api';
import type { RootRoutes } from '@/navigation/routes';
import { DayStepper } from '@/shared/ui/DayStepper';
import { Icon } from '@/shared/ui/Icon';
import { AppText } from '@/shared/ui/AppText';
import { ClassChips, SearchBox, useSettled } from '@/shared/ui/filters';
import { Card, Note, Pill, Stats } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { attendanceApi } from '../api';
import { GiveAttendance } from './GiveAttendance';
import { RegisterView } from './RegisterView';
import {
  cameCount,
  isSunday,
  leaveWords,
  MARK_WORD,
  periodWords,
  seenLetter,
  missedCount,
  type DayGroup,
  type DayLine,
  type Mark,
} from '../model';
import { TaggedName } from '@/features/students/ui/StudentTags';

const MARK_TONE = {
  present: 'green',
  absent: 'red',
  late: 'amber',
  half_day: 'violet',
  leave: 'sky',
} as const satisfies Record<Mark, keyof typeof tones>;

function Child({ line, taken }: { line: DayLine; taken: boolean }) {
  const shown = taken && !line.unmarked;
  const [ink, soft] = tones[MARK_TONE[line.status]];
  const note = !taken
    ? null
    : line.unmarked
    ? 'Not marked'
    : line.status === 'leave'
    ? [
        line.leave ? `On leave ${leaveWords(line.leave)}` : 'On leave',
        line.leave?.reason ?? line.reason,
      ]
        .filter(Boolean)
        .join(': ')
    : line.status === 'absent' || line.status === 'late'
    ? line.reason || 'Not informed'
    : line.status === 'half_day'
    ? [periodWords(line.periods), line.reason].filter(Boolean).join(' · ')
    : null;
  return (
    <View style={styles.child}>
      <AppText size={12} weight={700} color={colors.muted} style={styles.roll}>
        {String(line.rollNumber ?? line.position).padStart(2, '0')}
      </AppText>
      <View style={styles.childText}>
        <TaggedName id={line.id}>
          <AppText size={13.5} weight={600} numberOfLines={1}>
            {line.name}
          </AppText>
        </TaggedName>
        <AppText size={11.5} color={colors.muted} numberOfLines={2}>
          {[line.admissionNumber, note].filter(Boolean).join(' · ')}
        </AppText>
      </View>
      {shown ? (
        <View
          accessible
          accessibilityLabel={MARK_WORD[line.status]}
          style={[styles.mark, { backgroundColor: soft }]}
        >
          <AppText size={12} weight={800} color={ink}>
            {seenLetter(line.status)}
          </AppText>
        </View>
      ) : (
        <View style={styles.mark} />
      )}
    </View>
  );
}

function Group({
  group,
  open,
  onToggle,
  noSchool,
  date,
  canGive,
}: {
  group: DayGroup;
  open: boolean;
  onToggle: () => void;
  noSchool: boolean;
  date: string;
  canGive: boolean;
}) {
  // Every day of the class, not only this one: who came and who did not.
  const [register, setRegister] = useState(false);
  const sub = [
    `${group.total} ${group.total === 1 ? 'student' : 'students'}`,
    group.classTeacher
      ? `${group.motherWay ? 'Mother teacher' : 'Class teacher'}: ${
          group.classTeacher.name
        }`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={styles.group}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={group.label}
        accessibilityState={{ expanded: open }}
        style={styles.groupHead}
      >
        <View style={styles.childText}>
          <AppText size={15} weight={700}>
            {group.label}
          </AppText>
          <AppText size={12} color={colors.muted} numberOfLines={2}>
            {sub}
          </AppText>
        </View>
        {group.saved ? (
          <View style={styles.tally}>
            <Pill text={`${cameCount(group.counts)} here`} tone="green" />
            {missedCount(group.counts) > 0 && (
              <Pill text={`${missedCount(group.counts)} away`} tone="red" />
            )}
          </View>
        ) : noSchool ? null : (
          <Pill text="Not taken" tone="amber" />
        )}
        <View style={open ? styles.turned : undefined}>
          <Icon name="next" size={16} stroke={2} color={colors.chevron} />
        </View>
      </Pressable>
      {open && (canGive || !!group.given) && (
        <View style={styles.give}>
          <GiveAttendance
            unit={group}
            date={date}
            given={group.given ?? null}
            canChange={canGive}
          />
        </View>
      )}
      {open && (
        <Pressable
          onPress={() => setRegister(v => !v)}
          accessibilityRole="button"
          accessibilityLabel={`${register ? 'Day' : 'Register'} of ${
            group.label
          }`}
          style={styles.registerLink}
        >
          <AppText size={12.5} weight={700} color={colors.link}>
            {register ? 'Back to the day' : 'See the register (all days)'}
          </AppText>
        </Pressable>
      )}
      {open && register && (
        <View style={styles.registerBody}>
          <RegisterView
            classId={group.classId}
            sectionId={group.sectionId}
            teacher={false}
          />
        </View>
      )}
      {open &&
        !register &&
        group.students.map(line => (
          <Child key={line.id} line={line} taken={group.saved} />
        ))}
    </View>
  );
}

export function AttendanceScreen({
  asked,
  onBack,
  tab,
}: {
  /** The day and the class a pressed notification is about. */
  asked?: RootRoutes['AttendanceDay'];
  onBack?: () => void;
  tab?: boolean;
}) {
  const today = todayInIndia();
  const [date, setDate] = useState(asked?.date ?? today);
  const [classId, setClassId] = useState<string | null>(asked?.classId ?? null);
  const [typed, setTyped] = useState('');
  const [opened, setOpened] = useState<string[]>(
    asked?.classId ? [`${asked.classId}:${asked.sectionId ?? ''}`] : [],
  );
  const search = useSettled(typed).trim();

  const classes = useQuery({
    queryKey: queryKeys.studentClasses,
    queryFn: studentsApi.classes,
  });
  const query = useQuery({
    queryKey: queryKeys.studentsDay(date, classId, search),
    queryFn: () => attendanceApi.day(date, classId, search),
    placeholderData: keepPreviousData,
  });
  const day = query.data;
  const taken = (day?.summary.taken ?? 0) > 0;
  const noSchool = day?.holiday
    ? `Holiday: ${day.holiday.title}`
    : day && !taken && isSunday(day.date)
    ? 'Sunday: no school'
    : null;
  const keyOf = (g: DayGroup) => `${g.classId}:${g.sectionId ?? ''}`;
  // A search shows the children it found, in every class, without a tap.
  const isOpen = (g: DayGroup) => !!search || opened.includes(keyOf(g));
  const toggle = (g: DayGroup) =>
    setOpened(list =>
      list.includes(keyOf(g))
        ? list.filter(k => k !== keyOf(g))
        : [...list, keyOf(g)],
    );
  const reload = () => {
    void classes.refetch();
    void query.refetch();
  };

  return (
    <PageScreen
      title="Attendance"
      sub="Students, one day"
      onBack={onBack}
      tab={tab}
      refreshing={query.isRefetching}
      onRefresh={reload}
    >
      <DayStepper date={date} today={today} onChange={setDate} />
      <SearchBox
        value={typed}
        onChange={setTyped}
        placeholder="Search student"
      />
      <ClassChips
        classes={classes.data ?? []}
        value={classId}
        onChange={setClassId}
      />
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : !day ? (
        <ErrorCard error={query.error} onRetry={reload} />
      ) : day.summary.students === 0 ? (
        <EmptyCard
          icon="users"
          text={classId ? 'No child is in this class yet.' : 'No students yet.'}
        />
      ) : (
        <>
          {noSchool && <Note text={noSchool} tone="sky" icon="cal" />}
          <Stats
            items={[
              { value: day.summary.students, label: 'Students' },
              {
                value: taken ? cameCount(day.summary.counts) : '-',
                label: 'Here',
                tone: 'green',
              },
              {
                value: taken ? missedCount(day.summary.counts) : '-',
                label: 'Away',
                tone: 'red',
              },
              {
                value: `${day.summary.taken} of ${day.summary.classes}`,
                label: 'classes taken',
                tone: 'amber',
              },
            ]}
          />
          {day.groups.length === 0 ? (
            <EmptyCard icon="search" text="Nobody matches." />
          ) : (
            <Card style={styles.groups}>
              {day.groups.map(group => (
                <Group
                  key={keyOf(group)}
                  group={group}
                  open={isOpen(group)}
                  onToggle={() => toggle(group)}
                  noSchool={!!noSchool}
                  date={day.date}
                  canGive={!!day.canGive}
                />
              ))}
            </Card>
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  give: { paddingHorizontal: 14, paddingTop: 4 },
  registerLink: { paddingHorizontal: 14, paddingVertical: 10 },
  registerBody: { padding: 10, gap: 10 },
  groups: { padding: 0, overflow: 'hidden' },
  group: { borderBottomWidth: 1, borderBottomColor: colors.border },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  tally: { flexDirection: 'row', gap: 6 },
  turned: { transform: [{ rotate: '90deg' }] },
  child: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: '#f6f9ff',
  },
  roll: { minWidth: 24 },
  childText: { flex: 1, gap: 2 },
  mark: {
    minWidth: 34,
    paddingHorizontal: 4,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
