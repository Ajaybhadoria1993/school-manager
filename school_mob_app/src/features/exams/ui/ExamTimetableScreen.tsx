/** One exam's time table on its own screen: each day with its papers, their time, subject and classes. */
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { dot, fullDay } from '@/features/pages/format';
import { read } from '@/features/pages/http';
import { AppText } from '@/shared/ui/AppText';
import { Card, Note, Pill, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { examDays, examSummary, type ExamPaper } from '../timetableModel';

interface ExamDetail {
  papers: ExamPaper[];
  reportBefore?: number | null;
  note?: string | null;
}

export function ExamTimetableScreen({
  id,
  title,
  sub,
  teacher,
  onBack,
}: {
  id: string;
  title: string;
  sub?: string;
  /** A teacher reads the exam through the teacher route: the school-side one is for the office. */
  teacher?: boolean;
  onBack: () => void;
}) {
  const query = useQuery({
    queryKey: ['exams', 'timetable', id, !!teacher],
    queryFn: async () =>
      teacher
        ? (
            await read<{ exam: ExamDetail | null }>('/exams/teacher', {
              examId: id,
            })
          ).exam ?? { papers: [] }
        : read<ExamDetail>(`/exams/${id}`),
  });
  const days = useMemo(() => examDays(query.data?.papers ?? []), [query.data]);

  return (
    <PageScreen
      title={title}
      sub={query.data ? dot(sub, examSummary(days)) : sub}
      onBack={onBack}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !query.data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : days.length === 0 ? (
        <EmptyCard icon="cal" text="The time table is not made yet." />
      ) : (
        <>
          {!!(query.data.reportBefore || query.data.note) && (
            <Note
              text={dot(
                query.data.reportBefore
                  ? `Come ${query.data.reportBefore} minutes before`
                  : '',
                query.data.note,
              )}
            />
          )}
          {days.map(d => (
            <View key={d.date}>
              <SectionTitle title={fullDay(d.date)} />
              {d.papers.map(p => (
                <Card key={p.key} style={styles.paper}>
                  <View style={styles.words}>
                    <AppText size={14.5} weight={700} numberOfLines={2}>
                      {p.subject}
                    </AppText>
                    {!!p.classes && (
                      <AppText size={12} color={colors.muted}>
                        {p.classes}
                      </AppText>
                    )}
                    {!!p.more && (
                      <AppText size={12} color={colors.muted} numberOfLines={2}>
                        {p.more}
                      </AppText>
                    )}
                    {!!p.chapters && <AppText size={12}>{p.chapters}</AppText>}
                  </View>
                  <Pill text={p.time} tone="blue" />
                </Card>
              ))}
            </View>
          ))}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  paper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  words: { flex: 1, gap: 2 },
});
