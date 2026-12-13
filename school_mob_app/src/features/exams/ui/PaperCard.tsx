/**
 * One of the teacher's papers on My exams > My papers (docs/exams.md > Chapters of a paper), a card like CW & Homework's (2026-12-10, the
 * owner): who wrote the syllabus and when, **Preview** to read it, **Change** (or **Write syllabus**) for the chapters and their photos, saved
 * at once; the server says how many changes are left.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors } from '@/core/theme/theme';
import { stamp } from '@/core/utils/dates';
import { PhotoBox } from '@/features/classwork/ui/PhotoBox';
import { MAX_FILES_PER_PART, type NewPhoto } from '@/features/classwork/model';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { CardAction, CardActions } from '@/shared/ui/CardAction';
import { Card, Pill } from '@/shared/ui/kit';
import type { PRow } from '@/features/pages/types';
import { showToast } from '@/shared/ui/toast';
import { examsApi } from '../api';
import type { ChapterFile, ChaptersState } from '../chaptersModel';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { SyllabusPart } from './Syllabus';

export interface ChaptersRef {
  paperId: string;
  classId: string;
  /** "English · Class 5". */
  name: string;
  state: ChaptersState;
  /** False for a teacher of the subject whose chapters another teacher writes: they only read. */
  canWrite: boolean;
}

interface Draft {
  text: string;
  kept: ChapterFile[];
  added: NewPhoto[];
}

/** The lines of the card that its sub line does not already say. */
const MORE = ['Come by', 'Holiday'];

export function PaperCard({
  row,
  chapters,
}: {
  row: PRow;
  chapters: ChaptersRef;
}) {
  const [open, setOpen] = useState<'preview' | 'write' | null>(null);
  const c = chapters.state;
  const written = c.approved !== null;
  const canWrite = chapters.canWrite && c.changesLeft !== 0;
  const close = () => setOpen(null);
  const by = c.writtenBy ? ` by ${c.writtenBy}` : '';
  const left = c.changesLeft;
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <AppText size={15} weight={700}>
            {row.title}
          </AppText>
          <AppText size={12} color={colors.muted}>
            {row.sub}
          </AppText>
          {(row.details ?? [])
            .filter(([label]) => MORE.includes(label))
            .map(([label, value]) => (
              <AppText key={label} size={12} color={colors.muted}>
                {`${label} ${value}`}
              </AppText>
            ))}
        </View>
        {!!row.tag && <Pill text={row.tag} tone={row.tone ?? 'blue'} />}
      </View>
      {written && (
        <View style={styles.stamp}>
          {!!c.writtenAt && (
            <AppText size={11.5} color={colors.muted}>
              {`Written ${stamp(c.writtenAt)}${c.changedAt ? '' : by}`}
            </AppText>
          )}
          {!!c.changedAt && (
            <AppText size={11.5} color={colors.muted}>
              {`Last changed ${stamp(c.changedAt)}${by}`}
            </AppText>
          )}
          {chapters.canWrite && left !== undefined && (
            <AppText
              size={11.5}
              weight={700}
              color={left === 0 ? colors.muted : colors.link}
            >
              {left === 0
                ? 'Cannot be changed now'
                : `${left} ${left === 1 ? 'change' : 'changes'} left`}
            </AppText>
          )}
        </View>
      )}
      {(written || canWrite) && (
        <CardActions>
          {written && (
            <CardAction
              icon="eye"
              title="Preview"
              label={`Preview ${chapters.name}`}
              quiet
              onPress={() => setOpen('preview')}
            />
          )}
          {canWrite && (
            <CardAction
              icon={written ? 'pencil' : 'plus'}
              title={written ? 'Change' : 'Write syllabus'}
              label={
                written
                  ? `Change ${chapters.name}`
                  : `Write syllabus of ${chapters.name}`
              }
              quiet={written}
              onPress={() => setOpen('write')}
            />
          )}
        </CardActions>
      )}
      {open === 'preview' && (
        <SheetWindow title="Syllabus" sub={chapters.name} onClose={close}>
          <SyllabusPart text={c.approved ?? ''} files={c.approvedFiles} />
        </SheetWindow>
      )}
      {open === 'write' && (
        <SyllabusWindow chapters={chapters} onClose={close} />
      )}
    </Card>
  );
}

function SyllabusWindow({
  chapters,
  onClose,
}: {
  chapters: ChaptersRef;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const c = chapters.state;
  const savedFiles = c.approvedFiles ?? [];

  const [draft, setDraft] = useState<Draft>(() => ({
    text: c.approved ?? '',
    kept: savedFiles,
    added: [],
  }));
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (d: Draft) =>
      examsApi.writeChapters(
        chapters.paperId,
        {
          classId: chapters.classId,
          text: d.text.trim(),
          ...(savedFiles.length > 0 ? { keep: d.kept.map(f => f.id) } : {}),
        },
        d.added,
      ),
    onSuccess: async () => {
      showToast('Chapters saved.');
      onClose();
      // The list is read again, so the paper shows what was saved.
      await client.invalidateQueries({ queryKey: ['page'] });
    },
    onError: e => setError(apiErrorMessage(e)),
  });

  const submit = () => {
    if (!draft.text.trim() && draft.kept.length + draft.added.length === 0) {
      setError('Write the chapters or add a photo');
      return;
    }
    setError(null);
    save.mutate(draft);
  };

  return (
    <SheetWindow title="Syllabus" sub={chapters.name} onClose={onClose}>
      <View style={styles.box}>
        <AppTextInput
          label={`Chapters of ${chapters.name}`}
          value={draft.text}
          onChangeText={text => setDraft({ ...draft, text })}
          placeholder="Ch 1 to Ch 4, Poem: The Brook"
          multiline
          maxLength={500}
        />
        <PhotoBox
          part="syllabus"
          saved={draft.kept}
          added={draft.added}
          onAdd={photos =>
            setDraft(now => ({
              ...now,
              added: [...now.added, ...photos].slice(0, MAX_FILES_PER_PART),
            }))
          }
          onRemoveSaved={file =>
            setDraft({
              ...draft,
              kept: draft.kept.filter(f => f.id !== file.id),
            })
          }
          onRemoveAdded={photo =>
            setDraft({
              ...draft,
              added: draft.added.filter(p => p.uri !== photo.uri),
            })
          }
        />
        {!!error && (
          <AppText size={12} color={colors.danger}>
            {error}
          </AppText>
        )}
        <View style={styles.buttons}>
          <View style={styles.half}>
            <AppButton
              title="Save"
              icon="check"
              loading={save.isPending}
              onPress={submit}
            />
          </View>
          <View style={styles.half}>
            <AppButton
              title="Cancel"
              ghost
              disabled={save.isPending}
              onPress={onClose}
            />
          </View>
        </View>
      </View>
    </SheetWindow>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  headText: { flex: 1, gap: 2 },
  stamp: { gap: 1 },
  box: { gap: 12 },
  buttons: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
});
