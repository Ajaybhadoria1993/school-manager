/**
 * Syllabus & Target > Syllabus (2026-12-30, the owner): the chapters of each subject
 * the teacher teaches. They write the list (how many, each one's name) and mark
 * a chapter done; the school reads it under Academics > Syllabus, the targets
 * and the class work take their chapters from it.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colors, tones } from '@/core/theme/theme';
import { shortDay } from '@/core/utils/dates';
import { apiErrorMessage } from '@/core/network/apiClient';
import { TARGETS } from '@/features/targets/api';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { Card, Note, Progress } from '@/shared/ui/kit';
import { SmallButton } from '@/shared/ui/SmallButton';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { SYLLABUS, syllabusApi } from '../api';
import {
  doneOf,
  listMarked,
  nextOf,
  nowText,
  type ChapterInput,
  type SubjectSyllabus,
  type SyllabusChapter,
} from '../model';
import { SyllabusWindow, UndoWindow } from './SyllabusWindow';

/** One chapter: its number (a tick once done), its name, and Complete or Undo. */
function ChapterLine({
  chapter,
  next,
  busy,
  onMark,
}: {
  chapter: SyllabusChapter;
  /** The one to complete next: its button is the blue one. */
  next: boolean;
  busy: boolean;
  /** Left out: only to read. */
  onMark?: (done: boolean) => void;
}) {
  const { number, name, done, completedOn, late } = chapter;
  const [ink, soft] = tones[done ? 'green' : 'blue'];
  return (
    <View style={styles.line}>
      <View style={[styles.number, { backgroundColor: soft }]}>
        {done ? (
          <Icon name="check" size={14} color={ink} stroke={2.6} />
        ) : (
          <AppText size={12} weight={700} color={ink}>
            {number}
          </AppText>
        )}
      </View>
      <View style={styles.flex}>
        <AppText size={14} weight={600}>
          {name}
        </AppText>
        {(done || late) && (
          <AppText size={12} color={done ? tones.green[0] : tones.red[0]}>
            {done
              ? completedOn
                ? `Done ${shortDay(completedOn)}`
                : 'Done'
              : 'Late'}
          </AppText>
        )}
      </View>
      {onMark && (
        <SmallButton
          label={done ? 'Undo' : 'Complete'}
          says={`${done ? 'Undo' : 'Complete'} ${name}`}
          look={next ? 'main' : 'plain'}
          disabled={busy}
          onPress={() => onMark(!done)}
        />
      )}
    </View>
  );
}

function SyllabusCard({
  row,
  canWrite,
}: {
  row: SubjectSyllabus;
  canWrite: boolean;
}) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [undoing, setUndoing] = useState<SyllabusChapter | null>(null);
  const title = `${row.classLabel}, ${row.subjectName}`;
  const { chapters } = row;
  const done = doneOf(chapters);
  const next = nextOf(row);
  const save = useMutation({
    mutationFn: (list: ChapterInput[]) =>
      syllabusApi.save({
        classId: row.classId,
        sectionId: row.sectionId,
        subjectId: row.subjectId,
        chapters: list,
      }),
    onSuccess: async () => {
      if (writing) {
        setWriting(false);
        showToast('Syllabus saved.');
      }
      setUndoing(null);
      void client.invalidateQueries({ queryKey: TARGETS });
      void client.invalidateQueries({ queryKey: ['classwork'] });
      // The whole list is sent each time: the next change waits until this one is read again.
      await client.invalidateQueries({ queryKey: SYLLABUS });
    },
  });
  const close = () => {
    save.reset();
    setWriting(false);
    setUndoing(null);
  };

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.words}>
          <AppText size={15} weight={700}>
            {title}
          </AppText>
          <AppText size={12} color={colors.muted}>
            {nowText(row)}
          </AppText>
        </View>
        {canWrite && (
          <SmallButton
            icon={chapters.length ? 'pencil' : 'plus'}
            label={chapters.length ? 'Edit' : 'Write syllabus'}
            says={`${chapters.length ? 'Edit' : 'Write'} syllabus, ${title}`}
            look={chapters.length ? 'plain' : 'main'}
            disabled={save.isPending}
            onPress={() => {
              save.reset();
              setWriting(true);
            }}
          />
        )}
      </View>
      {chapters.length > 0 && (
        <>
          <Progress
            label={`Total ${chapters.length} ${
              chapters.length === 1 ? 'chapter' : 'chapters'
            }`}
            value={`${done} done`}
            percent={(done / chapters.length) * 100}
          />
          <Pressable
            onPress={() => setOpen(!open)}
            accessibilityRole="button"
            accessibilityLabel={`${open ? 'Hide' : 'Show'} chapters, ${title}`}
            accessibilityState={{ expanded: open }}
            style={styles.toggle}
          >
            <AppText size={13} weight={700} color={colors.link}>
              {open ? 'Hide chapters' : 'Show chapters'}
            </AppText>
            <View style={open ? styles.up : styles.down}>
              <Icon name="next" size={14} color={colors.link} stroke={2.2} />
            </View>
          </Pressable>
          {open && (
            <View>
              {chapters.map(c => (
                <ChapterLine
                  key={c.id}
                  chapter={c}
                  next={c.number === next?.number}
                  busy={save.isPending}
                  onMark={
                    canWrite
                      ? finished => {
                          save.reset();
                          if (finished) {
                            save.mutate(listMarked(chapters, c.id, true));
                          } else {
                            setUndoing(c);
                          }
                        }
                      : undefined
                  }
                />
              ))}
            </View>
          )}
        </>
      )}
      {save.error && !writing && !undoing ? (
        <Note text={apiErrorMessage(save.error)} tone="red" />
      ) : null}
      {undoing && (
        <UndoWindow
          chapter={undoing}
          busy={save.isPending}
          error={save.error}
          onClose={close}
          onUndo={() => save.mutate(listMarked(chapters, undoing.id, false))}
        />
      )}
      {writing && (
        <SyllabusWindow
          subject={title}
          chapters={chapters}
          busy={save.isPending}
          error={save.error}
          onClose={close}
          onSave={list => save.mutate(list)}
        />
      )}
    </Card>
  );
}

export function SyllabusView({ canWrite }: { canWrite: boolean }) {
  const res = useQuery({ queryKey: SYLLABUS, queryFn: syllabusApi.list });
  if (!res.data) {
    return res.isError ? (
      <ErrorCard error={res.error} onRetry={() => void res.refetch()} />
    ) : (
      <Skeleton height={160} />
    );
  }
  const mine = res.data.filter(r => r.mine);
  if (mine.length === 0) {
    return <EmptyCard icon="book" text="No subject is given to you yet." />;
  }
  return (
    <>
      {mine.map(r => (
        <SyllabusCard
          key={`${r.classId}-${r.sectionId ?? ''}-${r.subjectId}`}
          row={r}
          canWrite={canWrite}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  words: { flex: 1, gap: 2 },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    alignSelf: 'flex-start',
  },
  down: { transform: [{ rotate: '90deg' }] },
  up: { transform: [{ rotate: '-90deg' }] },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  number: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
