/**
 * Syllabus & Target > Target: the teacher writes the targets of each subject they
 * teach ("from which chapter to which, by which date, when"); a class teacher
 * also reads the other subjects of their class. Every change is saved on its own.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { shortDay } from '@/core/utils/dates';
import { AppText } from '@/shared/ui/AppText';
import { Card, SectionTitle } from '@/shared/ui/kit';
import { SmallButton } from '@/shared/ui/SmallButton';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { TARGETS, targetsApi } from '../api';
import {
  chapterNames,
  chaptersText,
  listWith,
  listWithout,
  targetText,
  syllabusText,
  WHEN_LABEL,
  type SubjectTargets,
  type TargetInput,
  type TargetLine,
} from '../model';
import { RemoveTargetWindow, TargetWindow } from './TargetWindows';

const MAX_TARGETS = 24;

/** A target to read: its chapters, the date and when, and the names of the chapters that have one. */
export function TargetWords({ line }: { line: TargetLine }) {
  const names = chapterNames(line);
  return (
    <View style={styles.target}>
      <AppText size={14.5} weight={700}>
        {chaptersText(line)}
      </AppText>
      <AppText size={12.5} color={colors.muted}>
        {`By ${shortDay(line.by)} · ${WHEN_LABEL[line.when]}`}
      </AppText>
      {names.map(name => (
        <AppText key={name} size={12.5}>
          {name}
        </AppText>
      ))}
    </View>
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
      <View>
        <AppText size={15} weight={700}>
          {showClass
            ? `${row.classLabel} · ${row.subjectName}`
            : row.subjectName}
        </AppText>
        <AppText size={12} color={colors.muted}>
          {[row.teacherName ?? 'No teacher', syllabusText(row)]
            .filter(Boolean)
            .join(' · ')}
        </AppText>
      </View>
      {row.lines.length === 0 ? (
        <AppText size={13} color={colors.muted}>
          No target yet
        </AppText>
      ) : (
        row.lines.map(l => (
          <View key={l.id} style={styles.line}>
            <TargetWords line={l} />
          </View>
        ))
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
  const [writing, setWriting] = useState<{ line?: TargetLine } | null>(null);
  const [removing, setRemoving] = useState<TargetLine | null>(null);
  const title = `${row.classLabel}, ${row.subjectName}`;
  const save = useMutation({
    mutationFn: (sent: { lines: TargetInput[]; done: string }) =>
      targetsApi.save({
        classId: row.classId,
        sectionId: row.sectionId,
        subjectId: row.subjectId,
        lines: sent.lines,
      }),
    onSuccess: (_, { done }) => {
      setWriting(null);
      setRemoving(null);
      showToast(done);
      void client.invalidateQueries({ queryKey: TARGETS });
    },
  });
  const close = () => {
    save.reset();
    setWriting(null);
    setRemoving(null);
  };
  const syllabus = syllabusText(row);

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.words}>
          <AppText size={15} weight={700}>
            {title}
          </AppText>
          {syllabus && (
            <AppText size={12} color={colors.muted}>
              {syllabus}
            </AppText>
          )}
        </View>
        {canWrite && row.lines.length < MAX_TARGETS && (
          <SmallButton
            icon="plus"
            label="Add target"
            says={`Add target, ${title}`}
            look="main"
            onPress={() => setWriting({})}
          />
        )}
      </View>
      {row.lines.length === 0 ? (
        <AppText size={13} color={colors.muted}>
          No target yet
        </AppText>
      ) : (
        row.lines.map(l => (
          <View key={l.id} style={styles.line}>
            <TargetWords line={l} />
            {canWrite && (
              <View style={styles.tools}>
                <SmallButton
                  icon="pencil"
                  label="Edit"
                  says={`Edit ${targetText(l)}`}
                  look="plain"
                  onPress={() => setWriting({ line: l })}
                />
                <SmallButton
                  label="Remove"
                  says={`Remove ${targetText(l)}`}
                  look="red"
                  onPress={() => setRemoving(l)}
                />
              </View>
            )}
          </View>
        ))
      )}
      {writing && (
        <TargetWindow
          subject={title}
          syllabus={row.syllabus}
          total={row.topicsTotal}
          line={writing.line}
          busy={save.isPending}
          error={save.error}
          onClose={close}
          onSave={input =>
            save.mutate({
              lines: listWith(row.lines, input),
              done: 'Target saved.',
            })
          }
        />
      )}
      {removing && (
        <RemoveTargetWindow
          busy={save.isPending}
          error={save.error}
          onClose={close}
          onRemove={() =>
            save.mutate({
              lines: listWithout(row.lines, removing.id),
              done: 'Target removed.',
            })
          }
        >
          <AppText size={13.5} weight={700}>
            {title}
          </AppText>
          <TargetWords line={removing} />
        </RemoveTargetWindow>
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
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  words: { flex: 1, gap: 2 },
  target: { gap: 2 },
  line: {
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 12,
  },
  tools: { flexDirection: 'row', gap: 8 },
});
