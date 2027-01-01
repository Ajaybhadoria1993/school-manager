/**
 * The marks of one class test: each child's marks out of the test's, or Absent; one Save. Whoever may only read (another subject's teacher) sees the
 * marks and nothing else. Marks are entered from the test's day. Whoever may write a test can change it, and take it away while it has no marks.
 */
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, font, tones } from '@/core/theme/theme';
import { todayInIndia, weekdayDay } from '@/core/utils/dates';
import { markText } from '@/features/exams/model';
import { AppButton } from '@/shared/ui/AppButton';
import { askAbsent } from '@/shared/ui/askFirst';
import { AppText } from '@/shared/ui/AppText';
import { SearchBox } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { Card, ClassAndDay, Note } from '@/shared/ui/kit';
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
import { LockedActions } from '@/features/requests/ui/LockedActions';
import { ChangeTill, MarkHistory } from '@/features/requests/ui/MarkHistory';
import { useChangeLock } from '@/features/requests/useChangeLock';
import { classTestsApi } from '../api';
import {
  savedTestEntry,
  testMarksProblem,
  typedAnew,
  type TestEntry,
  type TestStudent,
} from '../model';
import { TaggedName } from '@/features/students/ui/StudentTags';

export function ClassTestMarksScreen({
  id,
  title,
  onBack,
  onChange,
}: {
  id: string;
  /** The subject and topic, known before the test is read. */
  title: string;
  onBack: () => void;
  /** Opens the form that changes this test. */
  onChange: () => void;
}) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['classtests', 'sheet', id],
    queryFn: () => classTestsApi.sheet(id),
    // Read fresh each time: another teacher or the school may have entered marks.
    gcTime: 0,
  });
  const sheet = query.data;
  const [rows, setRows] = useState<Record<string, TestEntry>>({});
  const [tried, setTried] = useState(false);
  const [refusals, refuse] = useRefusals();
  const [search, setSearch] = useState('');

  const students = sheet?.students ?? [];
  const entryOf = (s: TestStudent): TestEntry =>
    rows[s.id] ?? savedTestEntry(s);
  const held = !!sheet && sheet.date <= todayInIndia();
  const marks = !!sheet && (sheet.canMark ?? sheet.canWrite);
  const editable = marks && held;
  const problem = sheet
    ? testMarksProblem(sheet.maxMarks, students.map(entryOf))
    : null;
  // 2026-12-29: a child's marks are their giver's to change for 15 minutes; then they take the school admin, or a request the admin accepted.
  const lock = useChangeLock(students.some(isLocked));
  const targetOf = (s: TestStudent): ChangeTarget => ({
    kind: 'test_marks',
    targetId: id,
    part: s.id,
  });
  const stateOf = (s: TestStudent) => lock.stateOf(targetOf(s), isLocked(s));
  const changed = students.filter(s => typedAnew(s, entryOf(s)));

  const done = () => {
    void client.invalidateQueries({ queryKey: ['classtests'] });
    void client.invalidateQueries({ queryKey: ['page'] });
  };

  const save = useMutation({
    mutationFn: () =>
      classTestsApi.saveMarks(
        id,
        changed.map(s => {
          const e = entryOf(s);
          return {
            studentId: s.id,
            marks: e.absent || e.marks === '' ? null : Number(e.marks),
            absent: e.absent,
          };
        }),
      ),
    onSuccess: saved => {
      done();
      // An accepted request is used up by the change.
      lock.refresh();
      showToast(
        saved.average === null
          ? 'Marks saved.'
          : `Marks saved. Class average ${saved.average}%.`,
      );
      leaveSaved();
    },
    onError: e => {
      // The server may have locked it meanwhile: read the sheet again.
      void client.invalidateQueries({ queryKey: ['classtests'] });
      showToast(apiErrorMessage(e), true);
    },
  });

  const remove = useMutation({
    mutationFn: () => classTestsApi.remove(id),
    onSuccess: () => {
      done();
      showToast('Test taken away.');
      leaveSaved();
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });

  const leaveSaved = useDiscardGuard(
    changed.length > 0,
    save.isPending || remove.isPending,
    onBack,
  );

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
    if (changed.length === 0) {
      showToast('Nothing changed in the marks.');
      return;
    }
    lock.askSure('these marks', () => save.mutate(), true);
  };

  const askRemove = () =>
    Alert.alert(
      'Take away this test?',
      'The class teacher, the school and the parents are told.',
      [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Take away',
        style: 'destructive',
        onPress: () => remove.mutate(),
      },
    ],
    );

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
      title={sheet ? `${sheet.subjectName}: ${sheet.topic}` : title}
      sub={sheet ? sheet.label : undefined}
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
            <ClassAndDay of={sheet.label} day={weekdayDay(sheet.date)} />
            <AppText size={13} weight={600}>
              {sheet.by
                ? `Teacher: ${sheet.by} · out of ${sheet.maxMarks}`
                : `Out of ${sheet.maxMarks}`}
            </AppText>
            <AppText size={12} color={colors.muted}>
              {sheet.marked > 0 || sheet.hasMarks
                ? `${sheet.marked} of ${students.length} marked${
                    sheet.average === null
                      ? ''
                      : ` · class average ${sheet.average}%`
                  }`
                : 'No marks yet'}
            </AppText>
            {editable && !lock.decides && <ChangeTill of={students} />}
          </Card>
          {!!sheet.holiday && (
            <Note text={`Holiday: ${sheet.holiday}`} tone="amber" />
          )}
          {!held ? (
            <Note
              text="Marks are entered once the test day has come."
              tone="amber"
            />
          ) : !marks ? (
            <Note
              text="You can only look at these marks: another teacher enters them."
              tone="sky"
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
                Number(e.marks) > sheet.maxMarks;
              return (
                <View key={s.id} style={styles.childBox}>
                  <View style={styles.child}>
                  <WrongSpot
                    on={editable && testMarksProblem(sheet.maxMarks, [e]) !== null}
                  />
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
                      askAbsent(s.name, !e.absent, () =>
                        setRows(r => ({
                          ...r,
                          [s.id]: { ...e, absent: !e.absent },
                        })),
                      )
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
                      marks={{
                        student: s,
                        lines: [],
                        outOf: sheet.maxMarks,
                        scale: [],
                        byGrade: false,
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
          {sheet.canWrite && sheet.detailsOpen !== false && (
            <AppButton
              title="Change this test"
              ghost
              onPress={onChange}
            />
          )}
          {sheet.canWrite && !(sheet.hasMarks ?? sheet.marked > 0) && (
            <AppButton
              title="Take away this test"
              icon="close"
              ghost
              loading={remove.isPending}
              onPress={askRemove}
            />
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 4 },
  sheet: { padding: 0, overflow: 'hidden' },
  childBox: {
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  child: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
