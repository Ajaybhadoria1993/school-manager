/**
 * The syllabus of one of the teacher's papers, behind a **Syllabus** button in its opened row on My exams > My papers (docs/exams.md >
 * Chapters of a paper): the chapters and their photos, written and changed here and saved at once (the server says how many changes are left).
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors } from '@/core/theme/theme';
import { PhotoBox } from '@/features/classwork/ui/PhotoBox';
import { MAX_FILES_PER_PART, type NewPhoto } from '@/features/classwork/model';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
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

export function ChaptersEditor({ chapters }: { chapters: ChaptersRef }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AppButton title="Syllabus" icon="book" onPress={() => setOpen(true)} />
      {open && (
        <SyllabusWindow chapters={chapters} onClose={() => setOpen(false)} />
      )}
    </>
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
  const canWrite = chapters.canWrite && c.changesLeft !== 0;
  const nothing = c.approved === null;
  const savedFiles = c.approvedFiles ?? [];

  const [draft, setDraft] = useState<Draft | null>(
    nothing && canWrite ? { text: '', kept: [], added: [] } : null,
  );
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
    if (!draft) {
      return;
    }
    if (!draft.text.trim() && draft.kept.length + draft.added.length === 0) {
      setError('Write the chapters or add a photo');
      return;
    }
    setError(null);
    save.mutate(draft);
  };

  const left = c.changesLeft;
  return (
    <SheetWindow title="Syllabus" sub={chapters.name} onClose={onClose}>
      {draft ? (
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
              setDraft(now =>
                now
                  ? {
                      ...now,
                      added: [...now.added, ...photos].slice(
                        0,
                        MAX_FILES_PER_PART,
                      ),
                    }
                  : now,
              )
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
                onPress={() => (nothing ? onClose() : setDraft(null))}
              />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.box}>
          {c.approved !== null ? (
            <SyllabusPart text={c.approved} files={c.approvedFiles} />
          ) : (
            <AppText size={13} color={colors.muted}>
              Not written yet
            </AppText>
          )}
          {canWrite && (
            <AppButton
              title="Change"
              icon="pencil"
              onPress={() => {
                setError(null);
                setDraft({
                  text: c.approved ?? '',
                  kept: savedFiles,
                  added: [],
                });
              }}
            />
          )}
        </View>
      )}
      {chapters.canWrite && !nothing && left !== undefined && (
        <AppText size={12} weight={700} color={colors.muted}>
          {left === 0
            ? 'No more changes'
            : `${left} ${left === 1 ? 'change' : 'changes'} left`}
        </AppText>
      )}
    </SheetWindow>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  buttons: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
});
