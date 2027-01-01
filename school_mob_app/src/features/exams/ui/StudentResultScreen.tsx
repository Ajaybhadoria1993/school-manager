/**
 * One child of the class teacher's class in an exam (2026-12-31, the owner: "student par click karun to uske number dikhe, poore subject ki list,
 * aur marksheet ka preview"): read only.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { dot, nearDay } from '@/features/pages/format';
import { useRootNavigation } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { Card, ListRow, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { childSubjects, type MarkState } from '../subjectResult';
import { useHeldClass } from '../useHeldClass';
import { MARK_TONE, MarkCards } from './MarkCards';

/** To the child before or after, in the list's order (A to Z). */
function Step({
  label,
  disabled,
  onPress,
}: {
  label: 'Previous' | 'Next';
  disabled: boolean;
  onPress: () => void;
}) {
  const next = label === 'Next';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label} student`}
      accessibilityState={{ disabled }}
      style={[styles.step, next && styles.next, disabled && styles.off]}
    >
      <View style={next && styles.turned}>
        <Icon name="back" size={15} color={colors.navy} stroke={2.2} />
      </View>
      <AppText size={13} weight={700} color={colors.navy}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function StudentResultScreen({
  examId,
  classId,
  sectionId,
  studentId: opened,
  title,
  label,
  onBack,
}: {
  examId: string;
  classId: string;
  sectionId: string | null;
  studentId: string;
  /** The child and the class, known before anything is read. */
  title: string;
  label: string;
  onBack: () => void;
}) {
  const navigation = useRootNavigation();
  const [studentId, setStudentId] = useState(opened);
  const [only, setOnly] = useState<MarkState | null>(null);
  const { query, held } = useHeldClass(examId, classId, sectionId);
  const list = held?.students ?? [];
  const at = list.findIndex(s => s.id === studentId);
  const child = at < 0 ? undefined : list[at];
  const step = (by: -1 | 1) => {
    const next = list[at + by];
    return {
      disabled: !next,
      onPress: () => {
        if (next) {
          setStudentId(next.id);
          setOnly(null);
        }
      },
    };
  };
  const subjects = held ? childSubjects(held, studentId) : [];
  const shown = subjects.filter(s => !only || s.state === only);
  const begun = subjects.some(s => s.state !== 'left');

  return (
    <PageScreen
      title={child?.name ?? title}
      sub={dot(
        label,
        child?.rollNumber != null ? `Roll ${child.rollNumber}` : '',
      )}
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
      ) : !child ? (
        <EmptyCard
          icon="users"
          text="This student is not in the class any more."
        />
      ) : (
        <>
          <View style={styles.steps}>
            <Step label="Previous" {...step(-1)} />
            <AppText size={12.5} weight={700} color={colors.muted}>
              {`${at + 1} of ${list.length}`}
            </AppText>
            <Step label="Next" {...step(1)} />
          </View>
          <MarkCards of={subjects} value={only} onChange={setOnly} />
          {begun && (
            <AppButton
              title="Preview marksheet"
              icon="file"
              onPress={() =>
                navigation.navigate('Marksheet', {
                  classId,
                  sectionId,
                  label,
                  studentId,
                })
              }
            />
          )}
          {child.total !== null && (
            <Card style={styles.total}>
              <AppText size={13} weight={600} color={colors.muted}>
                Total so far
              </AppText>
              <AppText size={16} weight={800}>
                {dot(
                  `${child.total} / ${child.outOf}`,
                  child.percent !== null ? `${child.percent}%` : '',
                )}
              </AppText>
            </Card>
          )}
          {shown.length === 0 && (
            <EmptyCard icon="file" text="No subject here." />
          )}
          {shown.map(s => (
            <ListRow
              key={s.id}
              title={s.name}
              day={nearDay(s.date)}
              sub={s.teachers}
              right={
                <Pill
                  text={s.words}
                  tone={s.words === 'Upcoming' ? 'grey' : MARK_TONE[s.state]}
                />
              }
            />
          ))}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  steps: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 112,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  next: { flexDirection: 'row-reverse' },
  turned: { transform: [{ rotate: '180deg' }] },
  off: { opacity: 0.35 },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
