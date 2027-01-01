/**
 * The marks of one paper for one class: each child's marks out of what the paper is out of, or Absent; one Save, checked first. A child's
 * marks are its giver's to change for 15 minutes (docs/requests.md): then changed only with a request the school admin accepted.
 */
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, font, tones } from '@/core/theme/theme';
import { clock12, shortDay, stamp, weekdayDay } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { askAbsent } from '@/shared/ui/askFirst';
import { AppText } from '@/shared/ui/AppText';
import { SearchBox, Segments } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { Card, Note } from '@/shared/ui/kit';
import { ToWrong, WrongSpot, useRefusals } from '@/shared/ui/scrollTop';
import { PageScreen } from '@/shared/ui/Screen';
import { useDiscardGuard } from '@/shared/ui/discard';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import {
  isLocked,
  mayChangeNow,
  type ChangeTarget,
} from '@/features/requests/model';
import { ChangeTill, MarkHistory } from '@/features/requests/ui/MarkHistory';
import { LockedActions } from '@/features/requests/ui/LockedActions';
import { useChangeLock } from '@/features/requests/useChangeLock';
import { examsApi } from '../api';
import {
  allAbsent,
  confirmWords,
  isFilled,
  lineAbsent,
  lineOpen,
  linesProblem,
  nothingChanged,
  outOfLocked,
  markText,
  savedEntry,
  sendOf,
  sheetProblem,
  withAbsent,
  type Box,
  type Entry,
  type MarksStudent,
  type SheetRef,
} from '../model';
import { GradeKey, GradePicker } from './GradeWindows';
import { TaggedName } from '@/features/students/ui/StudentTags';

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
  const [refusals, refuse] = useRefusals();
  const [search, setSearch] = useState('');
  // Number or grade, where the school leaves it to the teacher. A grade already given shows as the grade either way.
  const [chosen, setWay] = useState<'number' | 'grade'>('number');
  const [picking, setPicking] = useState<{ id: string; line: number | null } | null>(null);

  const lines = sheet?.lines ?? [];
  const scale = sheet?.scale ?? [];
  // The school admin may have said which of the two it is.
  const give = sheet?.give ?? 'either';
  const way = give === 'grades' ? 'grade' : give === 'marks' ? 'number' : chosen;
  const savedOut = sheet?.maxMarks == null ? '' : String(sheet.maxMarks);
  const out = outText ?? savedOut;
  const entryOf = (s: MarksStudent): Entry => rows[s.id] ?? savedEntry(s, lines);
  /** Writes one box: the child's only one, or the one of a line. */
  const write = (s: MarksStudent, line: number | null, box: Box) =>
    setRows(r => {
      const now = r[s.id] ?? savedEntry(s, lines);
      return {
        ...r,
        [s.id]:
          line === null
            ? { ...now, ...box, absent: false }
            : { ...now, absent: false, parts: (now.parts ?? []).map((p, i) => (i === line ? box : p)) },
      };
    });
  const students = sheet?.students ?? [];
  const editable = !!sheet && sheet.held && sheet.canWrite;
  const lock = useChangeLock(students.some(isLocked));
  const targetOf = (s: MarksStudent): ChangeTarget => ({
    kind: 'marks',
    targetId: sheetRef.paperId,
    part: s.id,
  });
  const stateOf = (s: MarksStudent) => lock.stateOf(targetOf(s), isLocked(s));
  const outEditable = editable && !!sheet && !outOfLocked(sheet);
  const problem = !editable
    ? null
    : lines.length > 0
    ? linesProblem(lines, students.map(entryOf))
    : sheetProblem(out, students.map(entryOf));

  const outWrong = lines.length === 0 && sheetProblem(out, []) !== null;
  const isWrong = (e: Entry) =>
    (lines.length > 0 ? linesProblem(lines, [e]) : sheetProblem(out, [e])) !==
    null;

  const save = useMutation({
    mutationFn: () =>
      examsApi.save(
        sheetRef,
        Number(out),
        students.map(s => sendOf(s, entryOf(s), lines)),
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
      leaveSaved();
    },
    onError: e => {
      // The server may have locked it meanwhile: read the sheet again.
      void client.invalidateQueries({ queryKey: ['exams'] });
      showToast(apiErrorMessage(e), true);
    },
  });

  const changed =
    editable && !nothingChanged(students, rows, out, savedOut, lines);
  const leaveSaved = useDiscardGuard(changed, save.isPending, onBack);

  const submit = () => {
    setTried(true);
    if (sheet && problem) {
      setSearch('');
      showToast(problem, true);
      refuse();
    }
    if (!sheet || problem || save.isPending) {
      return;
    }
    // Nothing different from what is saved: say so, and do not use up the teacher's one change (2026-12-08).
    if (sheet.entry && nothingChanged(students, rows, out, savedOut, lines)) {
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
  const filled = students.filter(s => isFilled(entryOf(s))).length;

  /** One box of a child: a number to type, or the grade (chosen in its window). */
  const boxOf = (s: MarksStudent, line: number | null, open: boolean) => {
    const e = entryOf(s);
    const box: Box = line === null ? { marks: e.marks, grade: e.grade ?? null } : e.parts?.[line] ?? { marks: '', grade: null };
    const max = line === null ? Number(out) : lines[line].max;
    const away = line === null ? e.absent : !!box.absent;
    const gradeOnly = line !== null && lines[line].max === null;
    const name = line === null ? s.name : `${s.name}, ${lines[line].name}`;
    const asGrade = gradeOnly || way === 'grade';
    if (asGrade) {
      return (
        <Pressable
          onPress={() => setPicking({ id: s.id, line })}
          disabled={!open || away}
          accessibilityRole="button"
          accessibilityLabel={`Grade of ${name}`}
          style={[styles.markBox, styles.gradeBox, (!open || away) && styles.off]}
        >
          <AppText size={14} weight={700} color={box.grade ? colors.ink : colors.chevron}>
            {away ? 'Absent' : box.grade ?? (box.marks || 'Grade')}
          </AppText>
        </Pressable>
      );
    }
    return (
      <TextInput
        value={away ? '' : box.marks}
        editable={open && !away}
        onChangeText={v => write(s, line, { marks: markText(v), grade: null })}
        placeholder={away ? 'Absent' : box.grade ?? '-'}
        placeholderTextColor={box.grade ? colors.ink : colors.chevron}
        keyboardType="decimal-pad"
        accessibilityLabel={`Marks of ${name}`}
        maxFontSizeMultiplier={1.3}
        style={[
          styles.markBox,
          (!open || away) && styles.off,
          !away && box.marks !== '' && !!max && Number(box.marks) > max && styles.wrong,
        ]}
      />
    );
  };
  /** An Absent button: the child's, or the one of a line (away in the oral, there in the written). */
  const absentButton = (on: boolean, open: boolean, label: string, words: string, press: () => void) => (
    <Pressable
      onPress={press}
      disabled={!open}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on, disabled: !open }}
      accessibilityLabel={label}
      hitSlop={4}
      style={[styles.absent, on && styles.absentOn, !open && styles.off]}
    >
      {on && <Icon name="check" size={12} color={tones.red[0]} stroke={2.6} />}
      <AppText size={11.5} weight={700} color={on ? tones.red[0] : colors.muted}>
        {words}
      </AppText>
    </Pressable>
  );
  const picked = picking ? students.find(s => s.id === picking.id) : undefined;
  const pickedEntry = picked ? entryOf(picked) : undefined;
  const pickedLine = picking?.line ?? null;
  const gradeOnlyPicked = pickedLine !== null && lines[pickedLine]?.max === null;

  return (
    <PageScreen
      title={sheet?.subject.name ?? title}
      sub={sheet ? `${sheet.label} · ${sheet.exam.name}` : undefined}
      onBack={onBack}
    >
      <ToWrong refusals={refusals} />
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
            {!sheet.gradeOnly && (
              <View style={styles.outRow}>
                <WrongSpot on={editable && outWrong} />
                <AppText size={13} weight={700}>
                  Marks out of
                </AppText>
                <TextInput
                  value={out}
                  editable={outEditable && lines.length === 0}
                  onChangeText={v => setOutText(v.replace(/\D/g, '').slice(0, 4))}
                  keyboardType="number-pad"
                  accessibilityLabel="Marks out of"
                  maxLength={4}
                  maxFontSizeMultiplier={1.3}
                  style={[styles.outBox, (!outEditable || lines.length > 0) && styles.off]}
                />
              </View>
            )}
            {editable && give === 'either' && (
              <Segments
                items={[
                  { key: 'number', label: 'Number' },
                  { key: 'grade', label: 'Grade' },
                ]}
                value={way}
                onChange={setWay}
              />
            )}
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
                {editable && <ChangeTill of={students} />}
              </View>
            )}
          </Card>
          {(way === 'grade' || lines.some(l => l.max === null)) && scale.length > 0 && <GradeKey scale={scale} />}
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
          ) : sheet.limited && students.some(isLocked) ? (
            <Note
              text={`${
                sheet.published
                  ? 'This class is published, so its marks are locked.'
                  : 'Marks are locked 15 minutes after they are saved.'
              } To change a child's marks, send a request to the school admin.`}
              tone="amber"
              icon="lock"
            />
          ) : null}
          {!!sheet.skipped && (
            <Note
              text={`${sheet.skipped} of this class ${
                sheet.skipped === 1 ? 'does' : 'do'
              } not take ${sheet.subject.name}, so ${
                sheet.skipped === 1 ? 'is' : 'are'
              } not listed.`}
              tone="sky"
            />
          )}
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
              return (
                <View key={s.id} style={styles.childBox}>
                  <WrongSpot on={editable && isWrong(e)} />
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
                      <TaggedName id={s.id}>
                        <AppText size={13.5} weight={600} numberOfLines={1}>
                          {s.name}
                        </AppText>
                      </TaggedName>
                      <AppText size={11.5} color={colors.muted}>
                        {s.admissionNumber}
                      </AppText>
                      <MarkHistory name={s.name} history={s.history} />
                    </View>
                    {lines.length === 0 && boxOf(s, null, open)}
                    {absentButton(
                      allAbsent(e, lines),
                      open,
                      `${s.name} was absent`,
                      lines.length > 0 ? 'Absent in all' : 'Absent',
                      () =>
                        askAbsent(
                          s.name,
                          !allAbsent(e, lines),
                          () =>
                            setRows(r => ({
                              ...r,
                              [s.id]: withAbsent(e, !allAbsent(e, lines), lines),
                            })),
                          lines.map(l => l.name).join(' and ') || undefined,
                        ),
                    )}
                  </View>
                  {lines.length > 0 && (
                    <View style={styles.lines}>
                      {lines.map((line, i) => (
                        <View key={line.name} style={styles.line}>
                          <AppText size={11.5} weight={700} color={colors.muted}>
                            {`${line.max === null ? line.name : `${line.name} (${line.max})`}${
                              line.opens
                                ? ` · from ${shortDay(line.opens)}`
                                : line.date
                                ? ` · ${shortDay(line.date)}`
                                : ''
                            }`}
                          </AppText>
                          {boxOf(s, i, editable && lineOpen(s, line, open))}
                          {!line.opens &&
                            absentButton(
                              !!e.parts?.[i]?.absent,
                              editable && lineOpen(s, line, open),
                              `${s.name} was absent in ${line.name}`,
                              'Absent',
                              () => {
                                const box = e.parts?.[i] ?? { marks: '', grade: null };
                                askAbsent(
                                  s.name,
                                  !box.absent,
                                  () => write(s, i, lineAbsent(box, !box.absent)),
                                  line.name,
                                );
                              },
                            )}
                        </View>
                      ))}
                    </View>
                  )}
                  {editable && (
                    <LockedActions
                      state={state}
                      target={targetOf(s)}
                      label={`the marks of ${s.name}`}
                      marks={{
                        student: s,
                        lines,
                        outOf: sheet.gradeOnly ? null : sheet.maxMarks,
                        scale,
                        byGrade: way === 'grade',
                      }}
                    />
                  )}
                </View>
              );
            })}
          </Card>
          {editable && (
            <>
              <AppText size={12} color={colors.muted}>
                {`${filled} of ${students.length} children have ${sheet.gradeOnly ? 'a grade' : 'marks'} or are absent.`}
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
          {picked && pickedEntry && (
            <GradePicker
              title={pickedLine === null ? picked.name : `${picked.name} · ${lines[pickedLine].name}`}
              scale={scale}
              counted={!gradeOnlyPicked}
              value={(pickedLine === null ? pickedEntry.grade : pickedEntry.parts?.[pickedLine]?.grade) ?? null}
              onPick={grade => {
                write(picked, pickedLine, { marks: '', grade });
                setPicking(null);
              }}
              onClose={() => setPicking(null)}
            />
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
  gradeBox: { alignItems: 'center', justifyContent: 'center', minHeight: 36 },
  lines: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingLeft: 30 },
  line: { alignItems: 'center', gap: 3 },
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
