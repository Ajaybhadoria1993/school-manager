/** The register of one class over a week or a month: who came on which days and who did not. Only looked at. */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { colors, tones } from '@/core/theme/theme';
import { periodOf, upTo, type Period } from '@/core/utils/dateRange';
import { shortDay, todayInIndia } from '@/core/utils/dates';
import { AppText } from '@/shared/ui/AppText';
import { DateFilter } from '@/shared/ui/DateFilter';
import { Card, Note } from '@/shared/ui/kit';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { attendanceApi } from '../api';
import {
  MARK_WORD,
  cameCount,
  seenLetter,
  type Mark,
  type RegisterStudent,
} from '../model';
import { TaggedName } from '@/features/students/ui/StudentTags';

const MARK_TONE = {
  present: 'green',
  absent: 'red',
  late: 'amber',
  half_day: 'violet',
  leave: 'sky',
} as const satisfies Record<Mark, keyof typeof tones>;

/** Days that were not Present, said in words: "Absent 3 Dec, 5 Dec". */
export const missedLines = (child: Pick<RegisterStudent, 'records'>) =>
  (['absent', 'late', 'half_day', 'leave'] as const)
    .map(mark => ({
      mark,
      days: child.records.filter(r => r.status === mark).map(r => r.date),
    }))
    .filter(line => line.days.length > 0);

function Child({ child, open }: { child: RegisterStudent; open: boolean }) {
  const [all, setAll] = useState(open);
  const { tally } = child;
  const lines = missedLines(child);
  return (
    <View style={styles.child}>
      <Pressable
        onPress={() => setAll(v => !v)}
        accessibilityRole="button"
        accessibilityLabel={`${child.name}, ${all ? 'hide' : 'show'} every day`}
        style={styles.childHead}
      >
        <View style={styles.flex}>
          <TaggedName id={child.id}>
            <AppText size={13.5} weight={600} numberOfLines={1}>
              {child.name}
            </AppText>
          </TaggedName>
          <AppText size={11.5} color={colors.muted}>
            {`${cameCount(tally)} came · ${tally.absent} absent · ${
              tally.leave
            } leave${tally.late ? ` · ${tally.late} late` : ''}${
              tally.half_day ? ` · ${tally.half_day} half day` : ''
            }`}
          </AppText>
        </View>
        <AppText
          size={13}
          weight={800}
          color={
            tally.percent === null
              ? colors.muted
              : tally.percent >= 75
              ? tones.green[0]
              : tones.red[0]
          }
        >
          {tally.percent === null ? '-' : `${tally.percent}%`}
        </AppText>
      </Pressable>
      {all ? (
        <View style={styles.cells}>
          {child.records.map(r => {
            const [ink, soft] = tones[MARK_TONE[r.status]];
            return (
              <View
                key={r.date}
                accessible
                accessibilityLabel={`${shortDay(r.date)}: ${
                  MARK_WORD[r.status]
                }`}
                style={[styles.cell, { backgroundColor: soft }]}
              >
                <AppText size={10.5} weight={700} color={colors.muted}>
                  {shortDay(r.date)}
                </AppText>
                <AppText size={12} weight={800} color={ink}>
                  {seenLetter(r.status)}
                </AppText>
              </View>
            );
          })}
        </View>
      ) : (
        lines.map(line => (
          <AppText
            key={line.mark}
            size={11.5}
            weight={600}
            color={tones[MARK_TONE[line.mark]][0]}
          >
            {`${MARK_WORD[line.mark]}: ${line.days.map(shortDay).join(', ')}`}
          </AppText>
        ))
      )}
    </View>
  );
}

export function RegisterView({
  classId,
  sectionId,
  teacher,
}: {
  classId: string;
  sectionId: string | null;
  /** A teacher looks through My class; the school through Attendance. */
  teacher: boolean;
}) {
  const today = todayInIndia();
  const [period, setPeriod] = useState<Period>(() => periodOf('week', today));
  const { from, to } = upTo(period, today);
  const query = useQuery({
    queryKey: queryKeys.register(
      `${classId}:${sectionId ?? ''}`,
      from,
      to,
      teacher,
    ),
    queryFn: () =>
      attendanceApi.register(teacher, classId, sectionId, from, to),
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  const taken = data?.days.filter(d => d.taken).length ?? 0;
  return (
    <>
      <DateFilter
        value={period}
        today={today}
        noFuture
        onChange={setPeriod}
      />
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : data.students.length === 0 ? (
        <EmptyCard icon="users" text="No child is in this class yet." />
      ) : (
        <>
          <Note
            text={
              taken === 0
                ? 'Attendance was not taken on these days.'
                : `${shortDay(data.from)} to ${shortDay(
                    data.to,
                  )}: attendance taken on ${taken} ${
                    taken === 1 ? 'day' : 'days'
                  }. Tap a child to see every day.`
            }
            tone={taken === 0 ? 'amber' : 'sky'}
            icon="cal"
          />
          <Card style={styles.sheet}>
            {data.students.map(child => (
              <Child key={child.id} child={child} open={false} />
            ))}
          </Card>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheet: { padding: 0 },
  child: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  childHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cells: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 4 },
  cell: {
    minWidth: 52,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: 'center',
  },
});
