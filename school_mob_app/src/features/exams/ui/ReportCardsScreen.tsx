/** Every child's report card of a class the signed-in class teacher holds, as the school prints it, to look at before the class is published. */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { Card } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { examsApi } from '../api';
import type { ClassReportCards, ReportCardData } from '../model';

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

/** One child's card: the school, the child, each subject's marks, the total and the result. */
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
              : `${s.marks} / ${s.outOf}${s.grade ? ` · ${s.grade}` : ''}`}
          </AppText>
        </View>
      ))}
      <View style={styles.rule} />
      <Lines
        items={[
          ['Total', totals ? `${totals.marks} / ${totals.outOf}` : null],
          ['Percentage', totals ? `${totals.percent}%` : null],
          ['Grade', totals?.grade],
          ['Result', totals ? RESULT_WORDS[totals.result] : null],
          ['Rank', card.rank ? `${card.rank.position} of ${card.rank.of}` : null],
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
  const place = { examId, classId, sectionId };
  const key = ['page', 'report-cards', examId, classId, sectionId];
  const client = useQueryClient();
  const query = useQuery({
    queryKey: key,
    queryFn: () => examsApi.reportCards(examId, { classId, sectionId }),
  });
  const cards = query.data?.items;
  // Only the class teacher (or the school) writes the remark; a helper teacher reads.
  const writes = query.data?.report.canPublish ?? false;
  const remarked = (studentId: string, remark: string | null) =>
    client.setQueryData<ClassReportCards>(key, now =>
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
    <PageScreen title="Report cards" sub={label} onBack={onBack}>
      {query.isPending ? (
        <Skeleton />
      ) : !cards ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        cards.map(card => (
          <React.Fragment key={card.student.id}>
            <ReportCardView card={card} />
            {writes && (
              <RemarkBox
                place={place}
                studentId={card.student.id}
                saved={card.remark}
                onSaved={remark => remarked(card.student.id, remark)}
              />
            )}
          </React.Fragment>
        ))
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
  rule: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
  remark: { gap: 8, marginBottom: 12 },
});
