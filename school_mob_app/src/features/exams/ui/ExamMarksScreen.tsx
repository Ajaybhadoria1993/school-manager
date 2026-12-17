/**
 * The marks of one paper for one class: each child's marks out of what the paper is out of, or Absent; one Save, checked first. A child's
 * marks saved are locked (docs/requests.md): changed only with a request the school admin accepted.
 */
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, font, tones } from '@/core/theme/theme';
import { clock12, stamp, weekdayDay } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { SearchBox } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { Card, Note } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { mayChangeNow, type ChangeTarget } from '@/features/requests/model';
import { LockedActions } from '@/features/requests/ui/LockedActions';
import { useChangeLock } from '@/features/requests/useChangeLock';
import { examsApi } from '../api';
import {
  confirmWords,
  nothingChanged,
  outOfLocked,
  markText,
  savedEntry,
  sheetProblem,
  type Entry,
  type MarksStudent,
  type SheetRef,
} from '../model';

export function ExamMarksScreen({
  sheetRef,
  title,
  onBack,
}: {
  sheetRef: SheetRef;
  /** The subject and class, known before the sheet is read. */
  title: string;
  onBack: () => void;
}) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [
      'exams',
      'marks',
      sheetRef.paperId,
      sheetRef.classId,
      sheetRef.sectionId,
    ],
    queryFn: () => examsApi.sheet(sheetRef),
    // The sheet is read fresh each time it is opened: another teacher or the school may have changed it.
    gcTime: 0,
  });
  const sheet = query.data;
  const [outText, setOutText] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, Entry>>({});
  const [tried, setTried] = useState(false);
  const [search, setSearch] = useState('');

  const savedOut = sheet?.maxMarks == null ? '' : String(sheet.maxMarks);
  const out = outText ?? savedOut;
  const entryOf = (s: MarksStudent): Entry => rows[s.id] ?? savedEntry(s);
  const students = sheet?.students ?? [];
  const editable = !!sheet && sheet.held && sheet.canWrite;
  const lock = useChangeLock(students.some(s => s.locked));
  const targetOf = (s: MarksStudent): ChangeTarget => ({
    kind: 'marks',
    targetId: sheetRef.paperId,
    part: s.id,
  });
  const stateOf = (s: MarksStudent) => lock.stateOf(targetOf(s), !!s.locked);
  const outEditable = editable && !!sheet && !outOfLocked(sheet);
  const problem = editable ? sheetProblem(out, students.map(entryOf)) : null;

  const save = useMutation({
    mutationFn: () =>
      examsApi.save(
        sheetRef,
        Number(out),
        students.map(s => {
          const e = entryOf(s);
          return {
            studentId: s.id,
            marks: e.absent || e.marks === '' ? null : Number(e.marks),
            absent: e.absent,
          };
        }),
      ),
    onSuccess: saved => {
      void client.invalidateQueries({ queryKey: ['exams'] });
      // An accepted request is used up by the change.
      lock.refresh();
      void client.invalidateQueries({ queryKey: ['page'] });
      const average =
        saved.average === null ? '' : ` Class average ${saved.average}%.`;
      showToast(
        `${saved.subject.name} marks of ${saved.label} are saved.${average}`,
      );
      onBack();
    },
    onError: e => {
      // The server may have locked it meanwhile: read the sheet again.
      void client.invalidateQueries({ queryKey: ['exams'] });
      showToast(apiErrorMessage(e), true);
    },
  });

  const submit = () => {
    setTried(true);
    if (!sheet || problem || save.isPending) {
      return;
    }
    // Nothing different from what is saved: say so, and do not use up the teacher's one change (2026-12-08).
    if (sheet.entry && nothingChanged(students, rows, out, savedOut)) {
      showToast('Nothing changed in the marks.');
      return;
    }
    const { title: ask, message } = confirmWords(sheet);
    Alert.alert(ask, message, [
      { text: 'Check again', style: 'cancel' },
      {
        text: sheet.limited ? 'Yes, save' : 'Save',
        onPress: () => save.mutate(),
      },
    ]);
  };

  const word = search.trim().toLowerCase();
  const shown = students.filter(
    s =>
      !word ||
      `${s.name} ${s.admissionNumber} ${s.rollNumber ?? ''}`
        .toLowerCase()
        .includes(word),
  );
  const filled = students.filter(s => {
    const e = entryOf(s);
    return e.absent || e.marks !== '';
  }).length;

  return (
    <PageScreen
      title={sheet?.subject.name ?? title}
      sub={sheet ? `${sheet.label} · ${sheet.exam.name}` : undefined}
      onBack={onBack}
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !sheet ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <Card style={styles.card}>
            <AppText size={13} weight={600}>
              {[
                weekdayDay(sheet.date),
                `${clock12(sheet.startTime)} – ${clock12(sheet.endTime)}`,
                sheet.topic,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            <View style={styles.outRow}>
              <AppText size={13} weight={700}>
                Marks out of
              </AppText>
              <TextInput
                value={out}
                editable={outEditable}
                onChangeText={v => setOutText(v.replace(/\D/g, '').slice(0, 4))}
                keyboardType="number-pad"
                accessibilityLabel="Marks out of"
                maxLength={4}
                maxFontSizeMultiplier={1.3}
                style={[styles.outBox, !outEditable && styles.off]}
              />
            </View>
            {sheet.entry && (
              <View style={styles.stamp}>
                <AppText size={11.5} color={colors.muted}>
                  {`Entered ${stamp(sheet.entry.enteredAt)} by ${
                    sheet.entry.enteredBy
                  }`}
                </AppText>
                {sheet.entry.editedAt !== sheet.entry.enteredAt && (
                  <AppText size={11.5} color={colors.muted}>
                    {`Last saved ${stamp(sheet.entry.editedAt)} by ${
                      sheet.entry.editedBy
                    }`}
                  </AppText>
                )}
              </View>
            )}
          </Card>
          {!sheet.held ? (
            <Note
              text="Marks are entered once the paper has been held."
              tone="amber"
            />
          ) : !sheet.canWrite ? (
            <Note
              text="You can only look at these marks: another teacher enters them."
              tone="sky"
            />
          ) : sheet.limited && students.some(s => s.locked) ? (
            <Note
              text="Marks saved are locked. To change a child's marks, send a request to the school admin."
              tone="amber"
              icon="lock"
            />
          ) : null}
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Search student"
          />
          <Card style={styles.sheet}>
            {shown.map(s => {
              const e = entryOf(s);
              const state = stateOf(s);
              const open = editable && mayChangeNow(state);
              const wrong =
                editable &&
                !e.absent &&
                e.marks !== '' &&
                Number(out) > 0 &&
                Number(e.marks) > Number(out);
              return (
                <View key={s.id} style={styles.childBox}>
                  <View style={styles.child}>
                    <AppText
                      size={12}
                      weight={700}
                      color={colors.muted}
                      style={styles.roll}
                    >
                      {s.rollNumber ?? ''}
                    </AppText>
                    <View style={styles.flex}>
                      <AppText size={13.5} weight={600} numberOfLines={1}>
                        {s.name}
                      </AppText>
                      <AppText size={11.5} color={colors.muted}>
                        {s.admissionNumber}
                      </AppText>
                    </View>
                    <TextInput
                      value={e.absent ? '' : e.marks}
                      editable={open && !e.absent}
                      onChangeText={v =>
                        setRows(r => ({
                          ...r,
                          [s.id]: { marks: markText(v), absent: false },
                        }))
                      }
                      placeholder={e.absent ? 'Absent' : '-'}
                      placeholderTextColor={colors.chevron}
                      keyboardType="decimal-pad"
                      accessibilityLabel={`Marks of ${s.name}`}
                      maxFontSizeMultiplier={1.3}
                      style={[
                        styles.markBox,
                        (!open || e.absent) && styles.off,
                        wrong && styles.wrong,
                      ]}
                    />
                    <Pressable
                      onPress={() =>
                        setRows(r => ({
                          ...r,
                          [s.id]: { marks: '', absent: !e.absent },
                        }))
                      }
                      disabled={!open}
                      accessibilityRole="checkbox"
                      accessibilityState={{
                        checked: e.absent,
                        disabled: !open,
                      }}
                      accessibilityLabel={`${s.name} was absent`}
                      style={[styles.absent, e.absent && styles.absentOn]}
                    >
                      {e.absent && (
                        <Icon
                          name="check"
                          size={12}
                          color={tones.red[0]}
                          stroke={2.6}
                        />
                      )}
                      <AppText
                        size={11.5}
                        weight={700}
                        color={e.absent ? tones.red[0] : colors.muted}
                      >
                        Absent
                      </AppText>
                    </Pressable>
                  </View>
                  {editable && (
                    <LockedActions
                      state={state}
                      target={targetOf(s)}
                      label={`the marks of ${s.name}`}
                    />
                  )}
                </View>
              );
            })}
          </Card>
          {editable && (
            <>
              <AppText size={12} color={colors.muted}>
                {`${filled} of ${students.length} children have marks or are absent.`}
              </AppText>
              {tried && problem && (
                <AppText size={12.5} weight={600} color={colors.danger}>
                  {problem}
                </AppText>
              )}
              <AppButton
                title="Save marks"
                icon="check"
                loading={save.isPending}
                onPress={submit}
              />
            </>
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 10 },
  outRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  outBox: {
    ...font(700),
    fontSize: 15,
    color: colors.ink,
    minWidth: 72,
    textAlign: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  stamp: { gap: 1 },
  sheet: { padding: 0, overflow: 'hidden' },
  childBox: {
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  child: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roll: { minWidth: 22 },
  markBox: {
    ...font(700),
    fontSize: 14,
    color: colors.ink,
    width: 64,
    textAlign: 'center',
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  off: { backgroundColor: '#f2f5fb', color: colors.muted },
  wrong: { borderColor: colors.danger },
  absent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  absentOn: { backgroundColor: tones.red[1], borderColor: tones.red[0] },
});
