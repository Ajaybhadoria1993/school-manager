/** The windows of a target (2026-12-30, the owner): writing one, and the question before one is taken off. */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors } from '@/core/theme/theme';
import { Tick, Window } from '@/features/home/ui/PresentWindows';
import { MAX_CHAPTER_NAME } from '@/features/syllabus/model';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { leaveWindow } from '@/shared/ui/discard';
import { ChipsField, DateField } from '@/shared/ui/forms';
import { Note, Pill } from '@/shared/ui/kit';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import {
  bySyllabus,
  chaptersOf,
  formOf,
  formProblems,
  inputOf,
  WHEN_LABEL,
  WHEN_LIST,
  type TargetForm,
  type TargetInput,
  type TargetLine,
  type TargetWhen,
} from '../model';

const WHEN_CHOICES = WHEN_LIST.map(id => ({ id, label: WHEN_LABEL[id] }));
const nothing = () => {};

/**
 * One target, new or saved: from which chapter to which, the date and when. How
 * many chapters the subject has, and the names of the ones chosen, come from its
 * syllabus; only a chapter the syllabus does not name can be named here.
 */
export function TargetWindow({
  subject,
  syllabus,
  total,
  line,
  busy,
  error,
  onClose,
  onSave,
}: {
  subject: string;
  syllabus?: string[];
  /** How many chapters the syllabus has. */
  total: number;
  line?: TargetLine;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onSave: (input: TargetInput) => void;
}) {
  const [form, setForm] = useState<TargetForm>(() => formOf(line));
  const [tried, setTried] = useState(false);
  // Closed until wanted: a box for each of many chapters would push the date far down.
  const [naming, setNaming] = useState(!!line?.names);
  const set = (patch: Partial<TargetForm>) =>
    setForm(now => ({ ...now, ...patch }));
  // As the window opened: the list may be read again under it.
  const [before] = useState(() => JSON.stringify(form));
  const leave = leaveWindow(JSON.stringify(form) !== before, busy, onClose);
  const problems = formProblems(form);
  const wrong = tried ? problems : {};
  const { known, unnamed } = bySyllabus(chaptersOf(form), syllabus);
  const send = () => {
    setTried(true);
    if (Object.keys(problems).length === 0) {
      onSave(inputOf(form, line?.id));
    }
  };
  const chapterBox = (key: 'from' | 'to', label: string) => (
    <View style={styles.flex}>
      <AppTextInput
        label={label}
        value={form[key]}
        keyboardType="number-pad"
        maxLength={2}
        onChangeText={t => set({ [key]: t.replace(/\D/g, '') })}
        error={wrong[key]}
      />
    </View>
  );
  return (
    <SheetWindow
      title={line ? 'Edit target' : 'Add target'}
      sub={subject}
      onClose={leave}
    >
      {total > 0 && (
        <View style={styles.total}>
          <Pill text={`Total chapters: ${total}`} />
        </View>
      )}
      <View style={styles.pair}>
        {chapterBox('from', 'From chapter')}
        {chapterBox('to', 'To chapter')}
      </View>
      {known.length > 0 && (
        <View style={styles.names}>
          {known.map(name => (
            <AppText key={name} size={13.5} weight={600}>
              {name}
            </AppText>
          ))}
        </View>
      )}
      {unnamed.length > 0 && !naming && (
        <AppButton
          title="Chapter names (optional)"
          icon="plus"
          ghost
          onPress={() => setNaming(true)}
        />
      )}
      {unnamed.length > 0 && naming && (
        <View style={styles.names}>
          <AppText size={13} weight={700}>
            Chapter names (optional)
          </AppText>
          {unnamed.map(n => (
            <AppTextInput
              key={n}
              label={`Chapter ${n}`}
              value={form.names[n] ?? ''}
              maxLength={MAX_CHAPTER_NAME}
              onChangeText={t => set({ names: { ...form.names, [n]: t } })}
            />
          ))}
        </View>
      )}
      <DateField
        label="Target date"
        value={form.by}
        onChange={by => set({ by })}
        error={wrong.by}
      />
      <ChipsField
        label="When"
        options={WHEN_CHOICES}
        values={form.when ? [form.when] : []}
        // One at a time: the one just pressed.
        onChange={ids => set({ when: (ids.at(-1) ?? '') as TargetWhen | '' })}
        error={wrong.when}
      />
      {error ? <Note text={apiErrorMessage(error)} tone="red" /> : null}
      <View style={styles.pair}>
        <View style={styles.flex}>
          <AppButton title="Cancel" ghost disabled={busy} onPress={leave} />
        </View>
        <View style={styles.flex}>
          <AppButton title="Save target" loading={busy} onPress={send} />
        </View>
      </View>
    </SheetWindow>
  );
}

/** "Are you sure?": Remove works only after the box is ticked, so a tap by mistake takes nothing off. */
export function RemoveTargetWindow({
  busy,
  error,
  onClose,
  onRemove,
  children,
}: {
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onRemove: () => void;
  /** Which target. */
  children: React.ReactNode;
}) {
  const [sure, setSure] = useState(false);
  return (
    <Window title="Remove this target?" onClose={busy ? nothing : onClose}>
      <AppText size={13.5} color={colors.muted}>
        Are you sure you want to remove it?
      </AppText>
      <View style={styles.which}>{children}</View>
      <Tick on={sure} onChange={setSure} label="Yes, remove this target" />
      {error ? <Note text={apiErrorMessage(error)} tone="red" /> : null}
      <View style={styles.pair}>
        <View style={styles.flex}>
          <AppButton title="Cancel" ghost disabled={busy} onPress={onClose} />
        </View>
        <View style={styles.flex}>
          <AppButton
            title="Remove"
            disabled={!sure}
            loading={busy}
            onPress={onRemove}
          />
        </View>
      </View>
    </Window>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pair: { flexDirection: 'row', gap: 10 },
  total: { flexDirection: 'row' },
  names: {
    gap: 8,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  which: {
    gap: 4,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
