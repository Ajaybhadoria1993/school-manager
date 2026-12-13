/**
 * CW & Homework > Target: the teacher writes the targets of each subject they
 * teach ("how many chapters, by which date, when"); a class teacher also reads
 * the other subjects of their class.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors } from '@/core/theme/theme';
import { mayChangeNow } from '@/features/requests/model';
import { LockedActions } from '@/features/requests/ui/LockedActions';
import { useChangeLock } from '@/features/requests/useChangeLock';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField, DateField } from '@/shared/ui/forms';
import { Card, Pill, SectionTitle } from '@/shared/ui/kit';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { TARGETS, targetsApi } from '../api';
import {
  changesSaved,
  draftOf,
  isChanged,
  lineProblem,
  linesOf,
  targetLock,
  targetText,
  topicsText,
  WHEN_LABEL,
  WHEN_LIST,
  type LineDraft,
  type SubjectTargets,
  type TargetWhen,
} from '../model';

const WHEN_CHOICES = WHEN_LIST.map(id => ({ id, label: WHEN_LABEL[id] }));
let made = 0;
const newLine = (): LineDraft => ({
  key: `new-${(made += 1)}`,
  chapters: '',
  by: '',
  when: '',
});

/** One target in one line, to read. */
function LineText({
  chapters,
  by,
  when,
}: {
  chapters: number;
  by: string;
  when: TargetWhen | '';
}) {
  return (
    <AppText size={13.5}>
      <AppText size={13.5} weight={700}>
        {targetText({ chapters, by })}
      </AppText>
      {when ? ` · ${WHEN_LABEL[when]}` : ''}
    </AppText>
  );
}

/** A subject of the class teacher's class, to read. */
export function TargetReadCard({
  row,
  showClass,
}: {
  row: SubjectTargets;
  showClass: boolean;
}) {
  return (
    <Card style={styles.card}>
      <AppText size={15} weight={700}>
        {showClass ? `${row.classLabel} · ${row.subjectName}` : row.subjectName}
      </AppText>
      <AppText size={12} color={colors.muted}>
        {[row.teacherName ?? 'No teacher', topicsText(row)]
          .filter(Boolean)
          .join(' · ')}
      </AppText>
      {row.lines.length === 0 ? (
        <AppText size={13} color={colors.muted}>
          No target yet
        </AppText>
      ) : (
        row.lines.map(l => <LineText key={l.id} {...l} />)
      )}
    </Card>
  );
}

function TargetCard({
  row,
  canWrite,
}: {
  row: SubjectTargets;
  canWrite: boolean;
}) {
  const client = useQueryClient();
  const lock = useChangeLock(!!row.targetId);
  const [draft, setDraft] = useState<LineDraft[]>(() => draftOf(row));
  const [error, setError] = useState<string | null>(null);
  // A save (or the list read again) starts again from what is kept.
  const [kept, setKept] = useState(row);
  if (kept !== row) {
    setKept(row);
    setDraft(draftOf(row));
  }
  const target = targetLock(row);
  const state = lock.stateOf(target, !!row.targetId);
  const open = mayChangeNow(state);
  const title = `${row.classLabel}, ${row.subjectName}`;
  const change = (key: string, patch: Partial<LineDraft>) =>
    setDraft(all => all.map(d => (d.key === key ? { ...d, ...patch } : d)));

  const save = useMutation({
    mutationFn: () =>
      targetsApi.save({
        classId: row.classId,
        sectionId: row.sectionId,
        subjectId: row.subjectId,
        lines: linesOf(draft),
      }),
    onSuccess: () => {
      showToast('Targets saved.');
      lock.refresh();
      void client.invalidateQueries({ queryKey: TARGETS });
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });
  const trySave = () => {
    const problem = draft.map(lineProblem).find(Boolean) ?? null;
    setError(problem);
    if (!problem) {
      lock.askSure('these targets', () => save.mutate(), true);
    }
  };
  const topics = topicsText(row);

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <AppText size={15} weight={700}>
            {title}
          </AppText>
          {topics && (
            <AppText size={12} color={colors.muted}>
              {topics}
            </AppText>
          )}
        </View>
        {row.targetId && !lock.decides && state === 'allowed' && (
          <Pill text="You can change it once" tone="green" />
        )}
      </View>
      {row.targetId && !lock.decides && !open && (
        <LockedActions
          state={state}
          target={target}
          label={`the targets of ${title}`}
        />
      )}
      {draft.length === 0 && (
        <AppText size={13} color={colors.muted}>
          No target yet
        </AppText>
      )}
      {draft.map(d =>
        (d.id && !open) || !canWrite ? (
          <LineText
            key={d.key}
            chapters={Number(d.chapters)}
            by={d.by}
            when={d.when}
          />
        ) : (
          <View key={d.key} style={styles.line}>
            <AppTextInput
              label="Chapters"
              value={d.chapters}
              keyboardType="number-pad"
              maxLength={2}
              onChangeText={t =>
                change(d.key, { chapters: t.replace(/\D/g, '') })
              }
            />
            <DateField
              label="Target date"
              value={d.by}
              onChange={by => change(d.key, { by })}
            />
            <ChoiceField
              label="When"
              value={d.when}
              options={WHEN_CHOICES}
              onChange={id => change(d.key, { when: id as TargetWhen })}
            />
            <AppButton
              title="Remove"
              ghost
              accessibilityLabel="Remove this target"
              onPress={() => setDraft(all => all.filter(x => x.key !== d.key))}
            />
          </View>
        ),
      )}
      {error && (
        <AppText size={12.5} weight={600} color={colors.danger}>
          {error}
        </AppText>
      )}
      {canWrite && (
        <AppButton
          title="Add target"
          icon="plus"
          ghost
          disabled={draft.length >= 24}
          onPress={() => setDraft(all => [...all, newLine()])}
        />
      )}
      {canWrite && isChanged(row, draft) && (
        <View style={styles.buttons}>
          <View style={styles.flex}>
            <AppButton
              title="Cancel"
              ghost
              onPress={() => {
                setDraft(draftOf(row));
                setError(null);
              }}
            />
          </View>
          <View style={styles.flex}>
            <AppButton
              title="Save targets"
              loading={save.isPending}
              disabled={changesSaved(row, draft) && !open}
              onPress={trySave}
            />
          </View>
        </View>
      )}
    </Card>
  );
}

export function TargetsView({ canWrite }: { canWrite: boolean }) {
  const res = useQuery({ queryKey: TARGETS, queryFn: targetsApi.list });
  if (!res.data) {
    return res.isError ? (
      <ErrorCard error={res.error} onRetry={() => void res.refetch()} />
    ) : (
      <Skeleton height={160} />
    );
  }
  const { rows } = res.data;
  if (rows.length === 0) {
    return <EmptyCard icon="book" text="No subject is given to you yet." />;
  }
  const mine = rows.filter(r => r.mine);
  const others = rows.filter(r => !r.mine);
  const keyOf = (r: SubjectTargets) => `${r.classId}-${r.sectionId ?? ''}`;
  const classes = [...new Map(others.map(r => [keyOf(r), r.classLabel]))];
  return (
    <>
      {mine.map(r => (
        <TargetCard
          key={`${keyOf(r)}-${r.subjectId}`}
          row={r}
          canWrite={canWrite}
        />
      ))}
      {classes.map(([key, label]) => (
        <React.Fragment key={key}>
          <SectionTitle title={`My class: ${label}`} />
          {others
            .filter(r => keyOf(r) === key)
            .map(r => (
              <TargetReadCard key={r.subjectId} row={r} showClass={false} />
            ))}
        </React.Fragment>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  flex: { flex: 1 },
  line: {
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 10,
  },
  buttons: { flexDirection: 'row', gap: 10 },
});
