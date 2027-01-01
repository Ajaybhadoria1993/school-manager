/** The child's ID card, exam admit card and report card, as the school prints them. */
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { clock12, longDay, weekdayDay } from '@/core/utils/dates';
import { useRootRoute } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/kit';
import { useAdmitCard, useIdCard, useReportCard } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { ChildSummary, SchoolHeader } from '../child/types';
import { otherDaysText } from '../exams/lines';

// Awaited: a paper of the class still has no marks.
const RESULT_WORDS = { pass: 'Pass', fail: 'Fail', awaited: 'Awaited' };

function Head({ school, sub }: { school: SchoolHeader; sub: string }) {
  return (
    <View style={styles.head}>
      <AppText size={17} weight={800} color={colors.navy} style={styles.middle}>
        {school.name}
      </AppText>
      {school.address ? (
        <AppText size={11} color={colors.muted} style={styles.middle}>
          {school.address}
        </AppText>
      ) : null}
      <AppText size={13} weight={700} color={colors.orange}>
        {sub}
      </AppText>
    </View>
  );
}

function Lines({
  items,
}: {
  items: [string, string | number | null | undefined][];
}) {
  return (
    <>
      {items
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([label, value]) => (
          <View key={label} style={styles.line}>
            <AppText size={12.5} color={colors.muted}>
              {label}
            </AppText>
            <AppText size={12.5} weight={700} style={styles.value}>
              {value}
            </AppText>
          </View>
        ))}
    </>
  );
}

function Id({ child }: { child: ChildSummary }) {
  const query = useIdCard(child.id);
  return (
    <Loaded query={query}>
      {card => (
        <Card style={styles.card}>
          <Head school={card.school} sub={`ID card · ${card.year.name}`} />
          {card.student.photo ? (
            <Image
              source={{ uri: card.student.photo }}
              style={styles.photo}
              accessibilityLabel="Photo"
            />
          ) : null}
          <Lines
            items={[
              ['Name', card.student.name],
              ['Class', card.student.classLabel],
              ['Roll number', card.student.rollNumber],
              ['Admission number', card.student.admissionNumber],
              ['Date of birth', card.student.dateOfBirth ? longDay(card.student.dateOfBirth) : null],
              ['Blood group', card.student.bloodGroup],
              ['Address', card.student.address],
              [
                card.guardian?.relation ?? 'Parent',
                card.guardian
                  ? [card.guardian.name, card.guardian.mobile]
                      .filter(Boolean)
                      .join(' · ')
                  : null,
              ],
              ['School phone', card.school.phone],
              ['Valid till', longDay(card.year.endDate)],
            ]}
          />
        </Card>
      )}
    </Loaded>
  );
}

function Admit({ child, examId }: { child: ChildSummary; examId: string }) {
  const query = useAdmitCard(child.id, examId);
  return (
    <Loaded query={query}>
      {card => (
        <Card style={styles.card}>
          <Head school={card.school} sub={`Admit card · ${card.exam.name}`} />
          <Lines
            items={[
              ['Name', card.student.name],
              ['Class', card.student.classLabel],
              ['Roll number', card.student.rollNumber],
              ['Admission number', card.student.admissionNumber],
              ["Father's name", card.student.fatherName],
            ]}
          />
          <View style={styles.rule} />
          {card.papers.map((p, i) => (
            <View key={i}>
              <AppText size={13} weight={700}>
                {p.subject}
              </AppText>
              <AppText size={12} color={colors.muted}>
                {[
                  weekdayDay(p.date),
                  `${clock12(p.start)} – ${clock12(p.end)}`,
                  p.gradeOnly ? 'Grade' : p.maxMarks ? `${p.maxMarks} marks` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
                  .concat(p.otherDays ? `\n${otherDaysText(p.otherDays)}` : '')}
              </AppText>
            </View>
          ))}
          {card.instructions.length > 0 && <View style={styles.rule} />}
          {card.instructions.map((line, i) => (
            <AppText key={i} size={12} color={colors.muted}>
              {`${i + 1}. ${line}`}
            </AppText>
          ))}
        </Card>
      )}
    </Loaded>
  );
}

function Report({ child, examId }: { child: ChildSummary; examId: string }) {
  const query = useReportCard(child.id, examId);
  return (
    <Loaded query={query}>
      {card => {
        const { student, totals } = card;
        // An exam given only in grades has no total: the grades themselves say whether it is passed.
        const byGrades = !card.subjects.some(s => s.given)
          ? null
          : card.subjects.some(s => s.passed === false)
          ? 'fail'
          : card.subjects.every(s => s.absent || s.given || s.marks !== null)
          ? 'pass'
          : 'awaited';
        const result = totals?.result ?? byGrades;
        const klass = [
          student.className,
          student.sectionCount > 1 ? student.sectionName : null,
        ]
          .filter(Boolean)
          .join(' - ');
        return (
          <Card style={styles.card}>
            <Head
              school={card.school}
              sub={`Report card · ${card.exam.name} · ${card.year.name}`}
            />
            <Lines
              items={[
                ['Name', student.name],
                ['Class', klass],
                ['Roll number', student.rollNumber],
                ['Admission number', student.admissionNumber],
                ['Class teacher', card.classTeacher],
              ]}
            />
            <View style={styles.rule} />
            {card.subjects.map(s => (
              <View key={s.subject} style={styles.line}>
                <AppText size={13} style={styles.flex}>
                  {s.subject}
                </AppText>
                <AppText
                  size={13}
                  weight={700}
                  color={s.passed === false ? colors.danger : colors.ink}
                >
                  {s.absent
                    ? 'Absent'
                    : s.given
                    ? `Grade ${s.given}`
                    : s.marks === null
                    ? '—'
                    : `${s.marks} / ${s.outOf}`}
                  {s.gradesIn?.length ? ` · ${s.gradesIn.join(', ')}` : ''}
                  {s.absentIn?.length ? ` · ${s.absentIn.join(', ')} absent` : ''}
                </AppText>
              </View>
            ))}
            <View style={styles.rule} />
            <Lines
              items={[
                ['Total', totals ? `${totals.marks} / ${totals.outOf}` : null],
                ['Percentage', totals ? `${totals.percent}%` : null],
                [
                  'Result',
                  result ? RESULT_WORDS[result] : null,
                ],
                [
                  'Attendance',
                  card.attendance.percent === null
                    ? null
                    : `${card.attendance.present} of ${card.attendance.days} days`,
                ],
                ['Remark', card.remark],
                ['Principal', card.principalName],
              ]}
            />
          </Card>
        );
      }}
    </Loaded>
  );
}

export function IdCardScreen() {
  return <ChildPage title="ID card">{child => <Id child={child} />}</ChildPage>;
}

export function AdmitCardScreen() {
  const { examId } = useRootRoute<'AdmitCard'>().params;
  return (
    <ChildPage title="Admit card">
      {child => <Admit child={child} examId={examId} />}
    </ChildPage>
  );
}

export function ReportCardScreen() {
  const { examId } = useRootRoute<'ReportCard'>().params;
  return (
    <ChildPage title="Report card">
      {child => <Report child={child} examId={examId} />}
    </ChildPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 8 },
  head: { alignItems: 'center', gap: 2, marginBottom: 6 },
  middle: { textAlign: 'center' },
  photo: {
    alignSelf: 'center',
    width: 110,
    height: 130,
    borderRadius: 14,
    marginBottom: 4,
  },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 14 },
  value: { flexShrink: 1, textAlign: 'right' },
  rule: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
});
