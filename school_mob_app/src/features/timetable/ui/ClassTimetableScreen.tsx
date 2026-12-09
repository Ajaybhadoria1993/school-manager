/** One class's week for the admin: pick a day, read every period with its time, subject and teacher. */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors, tones } from '@/core/theme/theme';
import {
  clock12,
  minutesInIndia,
  shortDay,
  todayInIndia,
  toMinutes,
} from '@/core/utils/dates';
import { dot, plural } from '@/features/pages/format';
import { read } from '@/features/pages/http';
import { AppText } from '@/shared/ui/AppText';
import { ClassChips } from '@/shared/ui/filters';
import { Badge, Card, Pill, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import {
  buildClassWeek,
  dateOfDay,
  openDay,
  weekdayNumber,
  weekOfDate,
  type ClassGrid,
  type WeekLine,
} from '../classModel';

function Line({ line, now }: { line: WeekLine; now: boolean }) {
  const time = (
    <View style={styles.time}>
      <AppText size={12.5} weight={700}>
        {clock12(line.start)}
      </AppText>
      <AppText size={11.5} color={colors.muted}>
        {clock12(line.end)}
      </AppText>
    </View>
  );
  if (line.kind !== 'period') {
    return (
      <View
        style={styles.rest}
        accessibilityLabel={`${line.label} ${clock12(line.start)}`}
      >
        <AppText
          size={12.5}
          weight={600}
          color={colors.muted}
          style={styles.restText}
        >
          {line.label}
        </AppText>
        <AppText size={11.5} color={colors.muted}>
          {`${clock12(line.start)} – ${clock12(line.end)}`}
        </AppText>
      </View>
    );
  }
  return (
    <Card style={now ? { ...styles.line, ...styles.now } : styles.line}>
      <Badge text={line.badge} hot={now} />
      <View style={styles.words}>
        <AppText
          size={14.5}
          weight={700}
          color={line.free ? colors.muted : colors.ink}
          numberOfLines={2}
        >
          {line.subject}
        </AppText>
        {!!(line.teacher || line.room) && (
          <AppText size={12} color={colors.muted} numberOfLines={2}>
            {dot(line.teacher, line.room)}
          </AppText>
        )}
      </View>
      {time}
    </Card>
  );
}

export function ClassTimetableScreen({
  classId,
  sectionId,
  label,
  onBack,
}: {
  classId: string;
  sectionId: string | null;
  label: string;
  onBack: () => void;
}) {
  const today = todayInIndia();
  // The school may give Week 2, 3 and 4 a timetable of their own: the one shown is the week this week is.
  const weekNo = weekOfDate(today);
  const query = useQuery({
    queryKey: ['timetable', 'grid', classId, sectionId, weekNo],
    queryFn: () =>
      read<ClassGrid>('/timetable/grid', { classId, sectionId, week: weekNo }),
  });
  const week = useMemo(
    () => (query.data ? buildClassWeek(query.data) : null),
    [query.data],
  );
  const [picked, setPicked] = useState<number | null>(null);
  // Opens on today's day when it has lessons, else on the first day that has some.
  const open = picked ?? (week ? openDay(week, weekdayNumber(today)) : null);
  const day = week?.days.find(d => d.day === open);
  const nowMinutes = open === weekdayNumber(today) ? minutesInIndia() : null;
  const grid = query.data;

  return (
    <PageScreen
      title={label}
      sub={
        grid
          ? dot(
              grid.classTeacher
                ? `Class teacher ${grid.classTeacher.name}`
                : '',
              `Week ${weekNo}`,
              grid.status === 'published' ? 'Published' : 'Draft',
            )
          : undefined
      }
      onBack={onBack}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : !week || !grid ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <ClassChips
            classes={week.days.map(d => ({
              id: String(d.day),
              name: `${d.short} ${Number(dateOfDay(today, d.day).slice(8))}`,
            }))}
            value={open === null ? null : String(open)}
            onChange={id => setPicked(id === null ? null : Number(id))}
            allLabel={null}
          />
          {!day || day.periods === 0 ? (
            <EmptyCard icon="cal" text="No periods on this day." />
          ) : (
            <>
              <View style={styles.summary}>
                <AppText size={15} weight={800}>
                  {`${day.name}, ${shortDay(dateOfDay(today, day.day))}`}
                </AppText>
                <Pill
                  text={dot(
                    plural(day.periods, 'period'),
                    `${clock12(day.start)} – ${clock12(day.end)}`,
                  )}
                  tone="blue"
                />
                {day.filled < day.periods && (
                  <Pill
                    text={`${day.periods - day.filled} free`}
                    tone="amber"
                  />
                )}
              </View>
              {day.lines.map(line => (
                <Line
                  key={line.key}
                  line={line}
                  now={
                    nowMinutes !== null &&
                    line.kind === 'period' &&
                    nowMinutes >= toMinutes(line.start) &&
                    nowMinutes < toMinutes(line.end)
                  }
                />
              ))}
            </>
          )}
          <SectionTitle title="Subjects and teachers" />
          <Card style={styles.subjects}>
            {week.subjects.map(s => (
              <View key={s.name} style={styles.subject}>
                <View style={styles.words}>
                  <AppText size={13.5} weight={600}>
                    {s.name}
                  </AppText>
                  {!!s.teacher && (
                    <AppText size={12} color={colors.muted}>
                      {s.teacher}
                    </AppText>
                  )}
                </View>
                <AppText size={12.5} weight={700} color={colors.link}>
                  {`${s.perWeek} a week`}
                </AppText>
              </View>
            ))}
          </Card>
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  now: { borderColor: colors.orange, borderWidth: 1.5 },
  words: { flex: 1, gap: 2 },
  time: { alignItems: 'flex-end', minWidth: 64 },
  rest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 6,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: tones.grey[1],
  },
  restText: { flex: 1 },
  subjects: { gap: 12 },
  subject: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
