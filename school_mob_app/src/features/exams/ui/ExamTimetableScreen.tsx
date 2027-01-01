/**
 * One exam's time table on its own screen: each day with its papers, their time and subject. With more than one class writing it, a button for
 * each class on top shows that class's own time table (the first open), and for the office All classes the whole school's (2026-12-10). A teacher's
 * classes are never mixed (2026-12-31, the owner).
 */
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors, tones } from '@/core/theme/theme';
import { dot, fullDay } from '@/features/pages/format';
import { read } from '@/features/pages/http';
import { AppText } from '@/shared/ui/AppText';
import { ClassChips } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { KeyboardRoom } from '@/shared/ui/KeyboardRoom';
import { Card, Note, Pill, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { SyllabusPhotos } from './Syllabus';
import {
  examClasses,
  examDays,
  examSummary,
  papersOfClass,
  type ExamPaper,
  type PaperLine,
} from '../timetableModel';

const ALL = 'all';

interface ExamDetail {
  papers: ExamPaper[];
  reportBefore?: number | null;
  note?: string | null;
}

/** A paper's topics and chapters, in a window that scrolls however long they are. */
function TopicWindow({
  paper,
  onClose,
}: {
  paper: PaperLine;
  onClose: () => void;
}) {
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardRoom>
        <Pressable style={styles.scrim} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <View style={styles.words}>
              <AppText size={16} weight={700}>
                {paper.subject}
              </AppText>
              {!!paper.classes && (
                <AppText size={12} color={colors.muted}>
                  {paper.classes}
                </AppText>
              )}
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={8}
              style={styles.close}
            >
              <Icon name="close" size={16} color={colors.navy} stroke={2.2} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody}>
            {!!paper.topic && <AppText size={14}>{paper.topic}</AppText>}
            {!!paper.chapters && <AppText size={14}>{paper.chapters}</AppText>}
            <SyllabusPhotos files={paper.photos} />
          </ScrollView>
        </View>
      </KeyboardRoom>
    </Modal>
  );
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
  const papers = useMemo(() => query.data?.papers ?? [], [query.data]);
  const classes = useMemo(() => examClasses(papers), [papers]);
  const [picked, setPicked] = useState<string | null>(null);
  const shown = classes.length > 1 ? picked ?? classes[0].id : ALL;
  const days = useMemo(
    () => examDays(shown === ALL ? papers : papersOfClass(papers, shown)),
    [papers, shown],
  );
  const [reading, setReading] = useState<PaperLine | null>(null);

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
          {classes.length > 1 && (
            <>
              <View style={styles.aboveChips} />
              <ClassChips
                classes={
                  teacher
                    ? classes
                    : [...classes, { id: ALL, name: 'All classes' }]
                }
                value={shown}
                onChange={setPicked}
                allLabel={null}
              />
            </>
          )}
          {query.data.reportBefore || query.data.note ? (
            <Note
              text={dot(
                query.data.reportBefore
                  ? `Come ${query.data.reportBefore} minutes before`
                  : '',
                query.data.note,
              )}
            />
          ) : classes.length > 1 ? null : (
            // Keeps the first day's title clear of the header.
            <View style={styles.top} />
          )}
          {days.map(d => (
            <View key={d.date}>
              <SectionTitle title={fullDay(d.date)} />
              {d.papers.map(p => (
                <Card
                  key={p.key}
                  style={p.over ? styles.paperOver : styles.paper}
                >
                  <View style={styles.words}>
                    <AppText size={14.5} weight={700} numberOfLines={2}>
                      {p.subject}
                    </AppText>
                    {shown === ALL && !!p.classes && (
                      <AppText size={12} color={colors.muted}>
                        {p.classes}
                      </AppText>
                    )}
                    {!!p.more && (
                      <AppText size={12} color={colors.muted} numberOfLines={2}>
                        {p.more}
                      </AppText>
                    )}
                  </View>
                  <View style={styles.side}>
                    {p.over && <Pill text="Over" tone="green" />}
                    <Pill text={p.time} tone={p.over ? 'grey' : 'blue'} />
                    {!!(p.topic || p.chapters || p.photos.length) && (
                      <Pressable
                        onPress={() => setReading(p)}
                        accessibilityRole="button"
                        accessibilityLabel={`Syllabus of ${p.subject}`}
                        hitSlop={6}
                        style={styles.topic}
                      >
                        <Icon name="book" size={14} color={colors.link} />
                        <AppText size={12} weight={700} color={colors.link}>
                          Syllabus
                        </AppText>
                      </Pressable>
                    )}
                  </View>
                </Card>
              ))}
            </View>
          ))}
        </>
      )}
      {reading && (
        <TopicWindow paper={reading} onClose={() => setReading(null)} />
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
  paperOver: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
    backgroundColor: tones.green[1],
    borderColor: tones.green[0],
  },
  words: { flex: 1, gap: 2 },
  top: { height: 34 },
  aboveChips: { height: 42 },
  side: { alignItems: 'flex-end', gap: 8 },
  topic: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  scrim: { flex: 1, backgroundColor: 'rgba(11,26,61,0.45)' },
  sheet: {
    maxHeight: '70%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 12,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sheetBody: { gap: 12, paddingBottom: 12 },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e6eeff',
  },
});
