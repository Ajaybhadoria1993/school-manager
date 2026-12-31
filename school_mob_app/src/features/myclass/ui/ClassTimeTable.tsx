/** The class's week for its class teacher, Mother teacher or helper: a day at a time, every period with its subject and teacher, and every subject with its teacher. */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { colors, tones } from '@/core/theme/theme';
import { addDays, clock12, shortDay, todayInIndia } from '@/core/utils/dates';
import { AppText } from '@/shared/ui/AppText';
import { Segments } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { Card, ListRow, Note, SectionTitle } from '@/shared/ui/kit';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { myClassApi } from '../api';
import { onLeaveWords } from '@/features/timetable/classModel';
import { unitKey, weekRows, type MyClassRef } from '../model';

const DAY = (name: string) => name.slice(0, 3);

/** How far ahead and back the weeks go (the server's limits). */
const FIRST_WEEK = -4;
const LAST_WEEK = 8;

function WeekBar({
  label,
  from,
  to,
  week,
  onChange,
}: {
  /** Whose week it is: "Class 2". */
  label: string;
  from: string | null;
  to: string | null;
  week: number;
  onChange: (week: number) => void;
}) {
  const name =
    week === 0
      ? 'This week'
      : week === 1
      ? 'Next week'
      : week === -1
      ? 'Last week'
      : null;
  return (
    <View style={styles.weekBar}>
      <Pressable
        onPress={() => onChange(week - 1)}
        disabled={week <= FIRST_WEEK}
        accessibilityRole="button"
        accessibilityLabel="Previous week"
        hitSlop={8}
        style={[styles.arrow, week <= FIRST_WEEK && styles.off]}
      >
        <Icon name="back" size={18} color={colors.navy} stroke={2.2} />
      </Pressable>
      <View style={styles.weekText}>
        <AppText size={13.5} weight={700}>
          {`${name ?? 'Week'} · ${label}`}
        </AppText>
        {from && to && (
          <AppText size={11.5} color={colors.muted}>
            {`${shortDay(from)} – ${shortDay(to)}`}
          </AppText>
        )}
      </View>
      <Pressable
        onPress={() => onChange(week + 1)}
        disabled={week >= LAST_WEEK}
        accessibilityRole="button"
        accessibilityLabel="Next week"
        hitSlop={8}
        style={[styles.arrow, week >= LAST_WEEK && styles.off]}
      >
        <Icon name="next" size={18} color={colors.navy} stroke={2.2} />
      </Pressable>
    </View>
  );
}

function OnLeave({
  leave,
  subject,
}: {
  leave: NonNullable<ReturnType<typeof weekRows>[number]['leave']>;
  subject: string;
}) {
  const words = onLeaveWords(leave, subject);
  return (
    <View>
      <AppText size={13.5} weight={700}>
        {words.title}
      </AppText>
      <AppText size={11.5} color={colors.muted}>
        {words.sub}
      </AppText>
      <AppText size={11.5} weight={700} color={tones.amber[0]}>
        {words.tag}
      </AppText>
    </View>
  );
}

export function ClassTimeTable({ unit }: { unit: MyClassRef }) {
  // The lessons are the same each week; what a week changes is its exams, holidays and special days.
  const [week, setWeek] = useState(0);
  const query = useQuery({
    queryKey: ['myclass', 'timetable', week],
    queryFn: () => myClassApi.timetables(week),
    placeholderData: keepPreviousData,
  });
  const c = query.data?.find(x => unitKey(x) === unitKey(unit));
  const todayDay = c?.today?.day;
  const [picked, setPicked] = useState<number | null>(null);
  const days = c?.week?.days ?? [];
  const day =
    picked ??
    (days.some(d => d.day === todayDay) ? todayDay : days[0]?.day) ??
    1;
  const exam = c?.examDays.find(e => e.day === day);
  const dateOf = (d: number) => (c ? addDays(c.weekFrom, d - 1) : '');
  const dayOff = c?.offDays.find(o => o.day === day);

  if (query.isPending) {
    return (
      <>
        <Skeleton />
        <Skeleton />
      </>
    );
  }
  if (!query.data) {
    return (
      <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
    );
  }
  if (!c || !c.week) {
    return (
      <EmptyCard
        icon="clock"
        text={`The school has not made the timetable of ${unit.label} yet.`}
      />
    );
  }
  const rows = weekRows(c, day);
  const today = todayInIndia();
  return (
    <>
      <WeekBar
        label={unit.label}
        from={c.weekFrom}
        to={c.weekTo}
        week={week}
        onChange={setWeek}
      />
      <Segments
        items={days.map(d => ({ key: String(d.day), label: DAY(d.name) }))}
        value={String(day)}
        onChange={k => setPicked(Number(k))}
      />
      <AppText size={12} color={colors.muted}>
        {`${c.week.days.find(d => d.day === day)?.name ?? ''} ${shortDay(
          dateOf(day),
        )}`}
      </AppText>
      {dayOff && <Note text={`No classes: ${dayOff.title}`} tone="sky" />}
      {c.today?.day === day && c.today.date === today && c.today.off && (
        <Note text={`Today: ${c.today.off}`} tone="sky" />
      )}
      {exam && (
        <Note
          text={`${exam.replacesLessons ? 'Exam' : 'Test'}: ${exam.papers
            .map(
              p =>
                `${p.subject.name} ${clock12(p.startTime)} – ${clock12(
                  p.endTime,
                )}`,
            )
            .join(', ')}${
            exam.replacesLessons ? '. The periods give way to it.' : ''
          }`}
          tone="amber"
          icon="file"
        />
      )}
      {!exam?.replacesLessons && !dayOff && (
        <Card style={styles.sheet}>
          {rows.length === 0 ? (
            <AppText size={13} color={colors.muted} style={styles.pad}>
              No school on this day.
            </AppText>
          ) : (
            rows.map(r =>
              r.kind === 'period' ? (
                <View key={r.key} style={[styles.row, r.leave && styles.away]}>
                  <View style={styles.when}>
                    <AppText size={12} weight={700}>
                      {r.label}
                    </AppText>
                    <AppText size={11} color={colors.muted}>
                      {`${clock12(r.start)} – ${clock12(r.end)}`}
                    </AppText>
                  </View>
                  <View style={styles.what}>
                    {r.leave ? (
                      <OnLeave leave={r.leave} subject={r.lessons.map(l => l.subject).join(' / ')} />
                    ) : r.lessons.length === 0 ? (
                      <AppText size={13} color={colors.muted}>
                        Free
                      </AppText>
                    ) : (
                      r.lessons.map(l => (
                        <View key={`${l.subject}-${l.teacher}`}>
                          <AppText size={13.5} weight={700}>
                            {l.subject}
                          </AppText>
                          <AppText size={11.5} color={colors.muted}>
                            {[l.teacher, l.room ? `Room ${l.room}` : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </AppText>
                        </View>
                      ))
                    )}
                    {r.substitute && !r.leave && (
                      <AppText size={11.5} weight={700} color={colors.danger}>
                        {`Teacher away: ${r.substitute} takes it`}
                      </AppText>
                    )}
                  </View>
                </View>
              ) : (
                <View key={r.key} style={styles.gap}>
                  <AppText size={11.5} color={colors.muted}>
                    {`${r.label} · ${clock12(r.start)} – ${clock12(r.end)}`}
                  </AppText>
                </View>
              ),
            )
          )}
        </Card>
      )}
      <SectionTitle title="Subjects and their teachers" />
      {c.subjects.map(s => (
        <ListRow
          key={s.subjectId}
          title={s.name}
          sub={[s.teacherName, `${s.periods} periods a week`]
            .filter(Boolean)
            .join(' · ')}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  weekBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  weekText: { alignItems: 'center' },
  arrow: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  off: { opacity: 0.35 },
  sheet: { padding: 0, overflow: 'hidden' },
  pad: { padding: 14 },
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  away: { backgroundColor: tones.amber[1] },
  when: { width: 92 },
  what: { flex: 1, gap: 4 },
  gap: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#f6f9ff',
  },
});
