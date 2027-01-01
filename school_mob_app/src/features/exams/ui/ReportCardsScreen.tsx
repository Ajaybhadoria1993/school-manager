/** Every child's report card of a class the signed-in class teacher holds, as the school prints it, to look at before the class is published. */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, tones } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { SearchBox } from '@/shared/ui/filters';
import { Card } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { examsApi } from '../api';
import {
  absentInText,
  type ClassReportCards,
  type ReportCardData,
} from '../model';
import { isFound } from '../subjectResult';

const RESULT_WORDS = { pass: 'Pass', fail: 'Fail', awaited: 'Awaited' };

function Lines({
  items,
}: {
  items: [string, string | number | null | undefined][];
}) {
  return (
    <>
      {items
        .filter(([, value]) => value !== null && value !== undefined && value !== '')
        .map(([label, value]) => (
          <View key={label} style={styles.line}>
            <AppText size={12.5} color={colors.muted}>
              {label}
            </AppText>
            <AppText size={13} weight={600} style={styles.value}>
              {String(value)}
            </AppText>
          </View>
        ))}
    </>
  );
}

/** One child's card: the school, the child, each subject's marks, the total and the result. No grade beside a subject and no rank (2027-01-01, the owner). */
export function ReportCardView({ card }: { card: ReportCardData }) {
  const { student, totals } = card;
  const klass = [
    student.className,
    student.sectionCount > 1 ? student.sectionName : null,
  ]
    .filter(Boolean)
    .join(' - ');
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <AppText size={16} weight={800} color={colors.navy} style={styles.middle}>
          {card.school.name}
        </AppText>
        <AppText size={13} weight={700} color={colors.orange}>
          {`Report card · ${card.exam.name} · ${card.year.name}`}
        </AppText>
      </View>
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
              ? s.given
              : s.marks === null
              ? '—'
              : `${s.marks} / ${s.outOf}`}
            {s.gradesIn ? ` · ${s.gradesIn.join(', ')}` : ''}
            {s.absentIn ? ` · ${absentInText(s.absentIn)}` : ''}
          </AppText>
        </View>
      ))}
      {!totals && <View style={styles.rule} />}
      {totals && (
        <View style={styles.total}>
          <AppText size={14} weight={700} color={colors.navy}>
            Total marks
          </AppText>
          <AppText size={18} weight={800} color={colors.navy}>
            {`${totals.marks} / ${totals.outOf}`}
          </AppText>
        </View>
      )}
      <Lines
        items={[
          ['Percentage', totals ? `${totals.percent}%` : null],
          ['Grade', totals?.grade],
          ['Result', totals ? RESULT_WORDS[totals.result] : null],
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
}

type Place = { examId: string; classId: string; sectionId: string | null };

const cardsKey = (p: Place) => [
  'page',
  'report-cards',
  p.examId,
  p.classId,
  p.sectionId,
];

/**
 * The class teacher's remark under one child's card (2026-12-17, the owner: "class teacher apne login se remark likh sake"): the school's own remark line,
 * saved on its own with the child and shown on the card at once (the cards are not read again). Written empty it goes.
 */
function RemarkBox({
  place,
  studentId,
  saved,
  onSaved,
}: {
  place: Place;
  studentId: string;
  saved: string | null;
  onSaved: (remark: string | null) => void;
}) {
  const [text, setText] = useState(saved ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changed = text.trim() !== (saved ?? '');

  async function submit() {
    setProblem(null);
    setSaving(true);
    try {
      const done = await examsApi.saveRemark(
        place.examId,
        place,
        studentId,
        text.trim(),
      );
      onSaved(done.remark);
      showToast(done.remark ? 'Remark saved' : 'Remark taken away');
    } catch (e) {
      setProblem(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.remark}>
      <AppTextInput
        label="Class teacher’s remark"
        value={text}
        onChangeText={setText}
        multiline
        maxLength={300}
        error={problem}
      />
      <AppButton
        title="Save remark"
        ghost
        onPress={() => void submit()}
        loading={saving}
        disabled={!changed}
      />
    </View>
  );
}

/**
 * One child: the card and the remark under it. Drawn again only when something of this child changes, so typing in the search stays quick with a whole
 * class on the page. A card that is not searched for is hidden, not taken away: a remark being written in it stays.
 */
const Child = React.memo(function ChildCard({
  card,
  writes,
  hidden,
  examId,
  classId,
  sectionId,
}: Place & { card: ReportCardData; writes: boolean; hidden: boolean }) {
  const client = useQueryClient();
  const studentId = card.student.id;
  const remarked = (remark: string | null) =>
    client.setQueryData<ClassReportCards>(
      cardsKey({ examId, classId, sectionId }),
      now =>
        now
          ? {
              ...now,
              items: now.items.map(c =>
                c.student.id === studentId ? { ...c, remark } : c,
              ),
            }
          : now,
    );
  return (
    <View style={[styles.child, hidden && styles.off]}>
      <ReportCardView card={card} />
      {writes && (
        <RemarkBox
          place={{ examId, classId, sectionId }}
          studentId={studentId}
          saved={card.remark}
          onSaved={remarked}
        />
      )}
    </View>
  );
});

export function ReportCardsScreen({
  examId,
  classId,
  sectionId,
  label,
  onBack,
}: {
  examId: string;
  classId: string;
  sectionId: string | null;
  label: string;
  onBack: () => void;
}) {
  const query = useQuery({
    queryKey: cardsKey({ examId, classId, sectionId }),
    queryFn: () => examsApi.reportCards(examId, { classId, sectionId }),
  });
  const cards = query.data?.items;
  const [typed, setTyped] = useState('');
  // Only the class teacher (until the class is published) or the school writes the remark; a helper teacher reads.
  const writes = query.data?.canRemark ?? false;
  const locked = !writes && (query.data?.report.canPublish ?? false);
  return (
    <PageScreen title="Report cards" sub={label} onBack={onBack}>
      {query.isPending ? (
        <Skeleton />
      ) : !cards ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <SearchBox
            value={typed}
            onChange={setTyped}
            placeholder="Search student"
          />
          {locked && (
            <AppText size={13} weight={600} color={colors.muted}>
              {query.data?.report.canTakeBack === false
                ? 'Sent to the parents, so the remarks are locked. Ask the school admin to change one.'
                : 'Published, so the remarks are locked. Take back to change one.'}
            </AppText>
          )}
          {!cards.some(c => isFound(c.student, typed)) && (
            <EmptyCard icon="users" text="No student here." />
          )}
          {cards.map(card => (
            <Child
              key={card.student.id}
              card={card}
              writes={writes}
              hidden={!isFound(card.student, typed)}
              examId={examId}
              classId={classId}
              sectionId={sectionId}
            />
          ))}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 8 },
  head: { alignItems: 'center', gap: 2, marginBottom: 6 },
  middle: { textAlign: 'center' },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 14 },
  value: { flexShrink: 1, textAlign: 'right' },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    marginVertical: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: tones.blue[1],
  },
  child: { gap: 12 },
  off: { display: 'none' },
  rule: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
  remark: { gap: 8, marginBottom: 12 },
});
