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
import { AppText } from '@/shared/ui/AppText';
import { SearchBox } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { Card, Note } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { classTestsApi } from '../api';
import {
  changeAfter,
  changesMarksIn,
  editsLine,
  hasEnteredMarks,
  savedTestEntry,
  testMarksProblem,
  type TestEntry,
  type TestStudent,
} from '../model';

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
  const [search, setSearch] = useState('');

  const students = sheet?.students ?? [];
  const entryOf = (s: TestStudent): TestEntry =>
    rows[s.id] ?? savedTestEntry(s);
  const held = !!sheet && sheet.date <= todayInIndia();
  const editable = !!sheet && sheet.canWrite && held;
  const problem = sheet
    ? testMarksProblem(sheet.maxMarks, students.map(entryOf))
    : null;
  // 2026-12-18: marks go in once and may change twice; a child's mark that is in cannot be typed over once they are final.
  const changing = changesMarksIn(students, entryOf);
  const frozen = (s: TestStudent) =>
    !!sheet?.locked && (s.absent || s.marks !== null);

  const done = () => {
    void client.invalidateQueries({ queryKey: ['classtests'] });
    void client.invalidateQueries({ queryKey: ['page'] });
  };

  const save = useMutation({
    mutationFn: () =>
      classTestsApi.saveMarks(
        id,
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
      done();
      showToast(
        saved.average === null
          ? 'Marks saved.'
          : `Marks saved. Class average ${saved.average}%.`,
      );
      onBack();
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });

  const remove = useMutation({
    mutationFn: () => classTestsApi.remove(id),
    onSuccess: () => {
      done();
      showToast('Test taken away.');
      onBack();
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });

  const submit = () => {
    setTried(true);
    if (!sheet || problem || save.isPending) {
      return;
    }
    Alert.alert(
      changing ? 'This changes marks that are already in' : 'Save the marks?',
      changing
        ? changeAfter(sheet.editsLeft)
        : 'Please check every child once.',
      [
        { text: 'Check again', style: 'cancel' },
        { text: 'Save', onPress: () => save.mutate() },
      ],
    );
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
              {`${weekdayDay(sheet.date)} · out of ${sheet.maxMarks}`}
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
            {hasEnteredMarks(students) && !!editsLine(sheet) && (
              <AppText
                size={12}
                weight={700}
                color={sheet.locked ? colors.danger : colors.muted}
              >
                {editsLine(sheet)}
              </AppText>
            )}
          </Card>
          {!!sheet.holiday && (
            <Note text={`Holiday: ${sheet.holiday}`} tone="amber" />
          )}
          {!held ? (
            <Note
              text="Marks are entered once the test day has come."
              tone="amber"
            />
          ) : !sheet.canWrite ? (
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
              const wrong =
                editable &&
                !e.absent &&
                e.marks !== '' &&
                Number(e.marks) > sheet.maxMarks;
              return (
                <View key={s.id} style={styles.child}>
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
                    editable={editable && !e.absent && !frozen(s)}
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
                      (!editable || e.absent || frozen(s)) && styles.off,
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
                    disabled={!editable || frozen(s)}
                    accessibilityRole="checkbox"
                    accessibilityState={{
                      checked: e.absent,
                      disabled: !editable || frozen(s),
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
  child: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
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
