/** Exam dates, the child's marks, and the class tests. */
import { roomName } from '@/core/utils/room';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/core/session/sessionStore';
import { may } from '@/core/session/types';
import { colors } from '@/core/theme/theme';
import { clock12, longDay, todayInIndia, weekdayDay } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { CardAction } from '@/shared/ui/CardAction';
import { Card, ListRow, Pill, SectionTitle } from '@/shared/ui/kit';
import { Segments } from '@/shared/ui/Segments';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { EmptyCard } from '@/shared/ui/states';
import { useExams, useTests } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { ChildExam, ChildSummary, ExamPaper } from '../child/types';
import { linesText, otherDaysText } from './lines';

type View_ = 'dates' | 'marks' | 'tests';

const percentTone = (percent: number) =>
  percent >= 60 ? 'green' : percent >= 33 ? 'amber' : 'red';

const marksText = (
  r: { marks: number | null; absent: boolean; grade?: string },
  outOf: number | null,
) =>
  r.absent
    ? 'Absent'
    : r.grade
    ? `Grade ${r.grade}`
    : r.marks === null
    ? '—'
    : `${r.marks} / ${outOf ?? '—'}`;

function Dates({ child, exams }: { child: ChildSummary; exams: ChildExam[] }) {
  const navigation = useRootNavigation();
  const user = useSession(s => s.user);
  const today = todayInIndia();
  const [syllabus, setSyllabus] = useState<ExamPaper | null>(null);
  const coming = exams.filter(e => e.papers.some(p => p.date >= today || p.otherDays?.some(d => d.date >= today)));

  if (coming.length === 0) {
    return <EmptyCard icon="cal" text="No exam dates to come." />;
  }
  return (
    <>
      {coming.map(exam => (
        <React.Fragment key={exam.id}>
          <SectionTitle title={exam.name} />
          {exam.seat?.room || may(user, 'child.documents') ? (
            <Card style={styles.seat}>
              <AppText size={13} weight={700} style={styles.flex}>
                {[
                  exam.seat?.rollNumber
                    ? `Roll ${exam.seat.rollNumber}`
                    : child.place?.label,
                  exam.seat?.room ? roomName(exam.seat.room) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
              {may(user, 'child.documents') && (
                <CardAction
                  title="Admit card"
                  onPress={() =>
                    navigation.navigate('AdmitCard', { examId: exam.id })
                  }
                />
              )}
            </Card>
          ) : null}
          {exam.papers.map(p => (
            <ListRow
              key={p.id}
              title={`${p.subject.name} · ${weekdayDay(p.date)}`}
              sub={[
                `${clock12(p.startTime)} – ${clock12(p.endTime)}`,
                p.reportTime ? `Reach by ${clock12(p.reportTime)}` : null,
              ]
                .filter(Boolean)
                .join(' · ')
                .concat(p.otherDays ? `\n${otherDaysText(p.otherDays)}` : '')}
              right={
                p.chapters || p.topic ? (
                  <CardAction title="Syllabus" onPress={() => setSyllabus(p)} />
                ) : (
                  <></>
                )
              }
            />
          ))}
        </React.Fragment>
      ))}
      {syllabus && (
        <SheetWindow
          title={`${syllabus.subject.name} syllabus`}
          sub={longDay(syllabus.date)}
          onClose={() => setSyllabus(null)}
        >
          {syllabus.topic ? <AppText>{syllabus.topic}</AppText> : null}
          {syllabus.chapters ? <AppText>{syllabus.chapters}</AppText> : null}
        </SheetWindow>
      )}
    </>
  );
}

function Marks({ exams }: { exams: ChildExam[] }) {
  const navigation = useRootNavigation();
  const user = useSession(s => s.user);
  const marked = exams.filter(e => e.papers.some(p => p.result));

  if (marked.length === 0) {
    return <EmptyCard icon="award" text="No marks yet." />;
  }
  return (
    <>
      {marked.map(exam => (
        <React.Fragment key={exam.id}>
          <SectionTitle title={exam.name} />
          {exam.summary ? (
            <Card style={styles.seat}>
              <View style={styles.flex}>
                <AppText size={22} weight={800}>
                  {`${exam.summary.percent}%`}
                </AppText>
                <AppText size={12} color={colors.muted}>
                  {`${exam.summary.marks} of ${exam.summary.outOf}`}
                </AppText>
              </View>
              {may(user, 'child.documents') && (
                <CardAction
                  title="Report card"
                  onPress={() =>
                    navigation.navigate('ReportCard', { examId: exam.id })
                  }
                />
              )}
            </Card>
          ) : null}
          {exam.papers
            .filter(p => p.result)
            .map(p => (
              <ListRow
                key={p.id}
                title={p.subject.name}
                sub={[longDay(p.date), linesText(p.result!.parts)]
                  .filter(Boolean)
                  .join('\n')}
                // Given as grades line by line: the lines say them all.
                right={
                  p.result!.grade && p.result!.parts?.length ? undefined : <Pill
                    text={marksText(p.result!, p.maxMarks)}
                    tone={
                      p.result!.percent === null
                        ? 'grey'
                        : percentTone(p.result!.percent)
                    }
                  />
                }
              />
            ))}
        </React.Fragment>
      ))}
    </>
  );
}

function Tests({ child }: { child: ChildSummary }) {
  const query = useTests(child.id);
  return (
    <Loaded query={query}>
      {data =>
        data.upcoming.length + data.results.length === 0 ? (
          <EmptyCard icon="file" text="No class tests yet." />
        ) : (
          <>
            {data.upcoming.length > 0 && <SectionTitle title="Coming tests" />}
            {data.upcoming.map(t => (
              <ListRow
                key={t.id}
                title={`${t.subjectName} · ${weekdayDay(t.date)}`}
                sub={[t.topic, `${t.maxMarks} marks`, t.holiday]
                  .filter(Boolean)
                  .join(' · ')}
              />
            ))}
            {data.results.length > 0 && <SectionTitle title="Test results" />}
            {data.results.map(t => (
              <ListRow
                key={t.id}
                title={t.subjectName}
                sub={`${t.topic} · ${longDay(t.date)}`}
                right={
                  <Pill
                    text={marksText(t, t.maxMarks)}
                    tone={t.percent === null ? 'grey' : percentTone(t.percent)}
                  />
                }
              />
            ))}
          </>
        )
      }
    </Loaded>
  );
}

function Body({ child }: { child: ChildSummary }) {
  const user = useSession(s => s.user);
  // The school may show parents exams, or only the diary's class tests.
  const views = [
    ...(may(user, 'child.exams')
      ? [
          { key: 'dates' as View_, label: 'Exam dates' },
          { key: 'marks' as View_, label: 'Marks' },
        ]
      : []),
    ...(may(user, 'child.diary')
      ? [{ key: 'tests' as View_, label: 'Class tests' }]
      : []),
  ];
  const [chosen, setChosen] = useState<View_>('dates');
  const view = views.some(v => v.key === chosen) ? chosen : views[0]?.key;
  const exams = useExams(child.id, may(user, 'child.exams'));

  if (!view) {
    return <EmptyCard icon="shield" text="Your school does not show these." />;
  }
  return (
    <>
      <Segments items={views} active={view} onSelect={setChosen} />
      {view === 'tests' ? (
        <Tests child={child} />
      ) : (
        <Loaded query={exams}>
          {data =>
            view === 'dates' ? (
              <Dates child={child} exams={data.items} />
            ) : (
              <Marks exams={data.items} />
            )
          }
        </Loaded>
      )}
    </>
  );
}

export function ExamsScreen() {
  return (
    <ChildPage title="Exams & marks" tab>
      {child => <Body child={child} />}
    </ChildPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  seat: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
