/** The windows of a syllabus: writing it (how many chapters, each one's name), and the question before a done chapter is not done again. */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, tones } from '@/core/theme/theme';
import { Tick, Window } from '@/features/home/ui/PresentWindows';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { leaveWindow } from '@/shared/ui/discard';
import { Note } from '@/shared/ui/kit';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import {
  draftsOf,
  grownTo,
  inputOf,
  MAX_CHAPTER_NAME,
  MAX_CHAPTERS,
  removedBy,
  type ChapterDraft,
  type ChapterInput,
  type SyllabusChapter,
} from '../model';

const nothing = () => {};

export function SyllabusWindow({
  subject,
  chapters,
  busy,
  error,
  onClose,
  onSave,
}: {
  subject: string;
  chapters: SyllabusChapter[];
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onSave: (chapters: ChapterInput[]) => void;
}) {
  const [rows, setRows] = useState<ChapterDraft[]>(() => draftsOf(chapters));
  const [total, setTotal] = useState(
    chapters.length > 0 ? String(chapters.length) : '',
  );
  const [tried, setTried] = useState(false);
  const [sure, setSure] = useState(false);
  const shown = rows.slice(0, Number(total));
  const removed = total === '' ? [] : removedBy(chapters, shown);
  const unsure = removed.length > 0 && !sure;
  // As the window opened: the list may be read again under it.
  const [before] = useState(() => JSON.stringify(inputOf(rows)));
  const leave = leaveWindow(
    JSON.stringify(inputOf(shown)) !== before,
    busy,
    onClose,
  );

  const changeTotal = (text: string) => {
    const digits = text.replace(/\D/g, '');
    const next =
      digits === '' ? '' : String(Math.min(Number(digits), MAX_CHAPTERS));
    setTotal(next);
    setRows(now => grownTo(now, Number(next)));
  };
  const name = (key: number, text: string) =>
    setRows(now => now.map(r => (r.key === key ? { ...r, name: text } : r)));
  const send = () => {
    setTried(true);
    if (total !== '' && !unsure) {
      onSave(inputOf(shown));
    }
  };

  return (
    <SheetWindow title="Syllabus" sub={subject} onClose={leave}>
      <AppTextInput
        label="Total chapters"
        value={total}
        keyboardType="number-pad"
        maxLength={2}
        onChangeText={changeTotal}
        error={
          tried && total === '' ? 'Enter how many chapters there are' : null
        }
      />
      {shown.map((r, i) => (
        <AppTextInput
          key={r.key}
          label={`Chapter ${i + 1}`}
          value={r.name}
          maxLength={MAX_CHAPTER_NAME}
          placeholder="Chapter name"
          onChangeText={text => name(r.key, text)}
        />
      ))}
      {removed.length > 0 && (
        <View style={styles.asks}>
          <AppText size={13} weight={700} color={tones.red[0]}>
            {`This removes: ${removed.map(c => c.name).join(', ')}`}
          </AppText>
          <Tick
            on={sure}
            onChange={setSure}
            label={
              removed.length === 1
                ? 'Yes, remove this chapter'
                : `Yes, remove ${removed.length} chapters`
            }
          />
          {tried && unsure && (
            <AppText size={12.5} color={tones.red[0]}>
              Tick the box to remove
            </AppText>
          )}
        </View>
      )}
      {error ? <Note text={apiErrorMessage(error)} tone="red" /> : null}
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <AppButton title="Cancel" ghost disabled={busy} onPress={leave} />
        </View>
        <View style={styles.flex}>
          <AppButton title="Save" loading={busy} onPress={send} />
        </View>
      </View>
    </SheetWindow>
  );
}

/** Asked before Undo (2026-12-30, the owner): a press by mistake takes nothing back. */
export function UndoWindow({
  chapter,
  busy,
  error,
  onClose,
  onUndo,
}: {
  chapter: SyllabusChapter;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onUndo: () => void;
}) {
  return (
    <Window title="Undo this chapter?" onClose={busy ? nothing : onClose}>
      <AppText size={14} color={colors.muted}>
        <AppText size={14} weight={700}>
          {`${chapter.number}. ${chapter.name}`}
        </AppText>
        {' will be marked not done.'}
      </AppText>
      {error ? <Note text={apiErrorMessage(error)} tone="red" /> : null}
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <AppButton title="Cancel" ghost disabled={busy} onPress={onClose} />
        </View>
        <View style={styles.flex}>
          <AppButton title="Yes, undo" loading={busy} onPress={onUndo} />
        </View>
      </View>
    </Window>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  asks: {
    gap: 8,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: tones.red[1],
  },
  buttons: { flexDirection: 'row', gap: 10 },
});
