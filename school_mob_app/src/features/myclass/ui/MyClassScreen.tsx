/** My class: the students of a class I hold or teach, and its attendance for the day. */
import React, { useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { useSession } from '@/core/session/sessionStore';
import { can } from '@/core/utils/permissions';
import { colors, font, tones } from '@/core/theme/theme';
import { initialsOf, todayInIndia, weekdayDay } from '@/core/utils/dates';
import {
  isSunday,
  leaveWords,
  MARK_LETTER,
  type Mark,
  type MarkCounts,
} from '@/features/attendance/model';
import { RegisterView } from '@/features/attendance/ui/RegisterView';
import { Avatar } from '@/features/students/ui/Avatar';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { DayStepper } from '@/shared/ui/DayStepper';
import { ClassChips, Segments } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { Card, ListRow, Note, Stats } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { myClassApi } from '../api';
import { LeaveWindow } from './LeaveWindow';
import { ClassTimeTable } from './ClassTimeTable';
import { TeachersView } from './TeachersView';
import {
  unitKey,
  type ClassDay,
  type Marks,
  REASONS,
  type MyClassRef,
  type SheetStudent,
} from '../model';

type View_ = 'students' | 'attendance' | 'teachers' | 'timetable';

const MARKS: { value: Mark; word: string }[] = [
  { value: 'present', word: 'Present' },
  { value: 'absent', word: 'Absent' },
  { value: 'late', word: 'Late' },
  { value: 'leave', word: 'Leave' },
];

const MARK_TONE = {
  present: 'green',
  absent: 'red',
  late: 'amber',
  leave: 'sky',
} as const satisfies Record<Mark, keyof typeof tones>;

function Students({
  students,
  label,
  teacher,
}: {
  students: {
    id: string;
    name: string;
    admissionNumber: string;
    place: { rollNumber: number | null } | null;
    primaryGuardian: { name: string; mobile: string | null } | null;
  }[];
  label: string;
  teacher: string | null;
}) {
  if (students.length === 0) {
    return <EmptyCard icon="users" text="No child is in this class yet." />;
  }
  return (
    <>
      <AppText size={12.5} color={colors.muted} style={styles.lead}>
        {[
          `${label} · ${students.length} ${
            students.length === 1 ? 'student' : 'students'
          }`,
          teacher,
        ]
          .filter(Boolean)
          .join(' · ')}
      </AppText>
      {students.map(s => {
        const mobile = s.primaryGuardian?.mobile;
        return (
          <ListRow
            key={s.id}
            lead={<Avatar text={initialsOf(s.name)} />}
            title={s.name}
            sub={[
              s.place?.rollNumber ? `Roll ${s.place.rollNumber}` : null,
              s.admissionNumber,
            ]
              .filter(Boolean)
              .join(' · ')}
            right={
              mobile ? (
                <Pressable
                  onPress={() =>
                    Linking.openURL(`tel:${mobile}`).catch(() =>
                      showToast('This phone cannot make the call.', true),
                    )
                  }
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${s.primaryGuardian?.name}`}
                  style={styles.call}
                >
                  <Icon name="phone" size={18} color={tones.green[0]} />
                </Pressable>
              ) : (
                <></>
              )
            }
          />
        );
      })}
    </>
  );
}

function MarkButtons({
  student,
  status,
  onPick,
}: {
  student: string;
  status: Mark | null;
  onPick: (mark: Mark) => void;
}) {
  return (
    <View style={styles.marks}>
      {MARKS.map(m => {
        const on = status === m.value;
        const [ink, soft] = tones[MARK_TONE[m.value]];
        return (
          <Pressable
            key={m.value}
            onPress={() => onPick(m.value)}
            accessibilityRole="button"
            accessibilityLabel={`${m.word} of ${student}`}
            accessibilityState={{ selected: on }}
            style={[
              styles.markButton,
              on && { backgroundColor: soft, borderColor: ink },
            ]}
          >
            <AppText size={12} weight={800} color={on ? ink : colors.muted}>
              {MARK_LETTER[m.value]}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

function Attendance({ unit, canMark }: { unit: MyClassRef; canMark: boolean }) {
  const client = useQueryClient();
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const [marks, setMarks] = useState<Marks>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  // A day already saved is only read until the teacher says they want to change it (2026-12-10, the owner).
  const [editing, setEditing] = useState(false);
  // The day sheet, or the register of some days (looked at by everyone who may see this class).
  const [mode, setMode] = useState<'day' | 'register'>('day');
  // Leave tapped for a child with no leave written yet: the window asks for the days and the reason first.
  const [leaving, setLeaving] = useState<{ id: string; name: string } | null>(
    null,
  );
  const query = useQuery({
    queryKey: queryKeys.classDay(unitKey(unit), date, canMark),
    queryFn: () =>
      canMark ? myClassApi.sheet(unit, date) : myClassApi.seen(unit, date),
    placeholderData: keepPreviousData,
  });
  const save = useMutation({
    mutationFn: (day: ClassDay) =>
      myClassApi.save(unit, date, day.students, marks, reasons),
    onSuccess: saved => {
      const c = saved.counts;
      showToast(
        `${saved.label}: ${c.present} present, ${c.absent} absent, ${c.late} late, ${c.leave} on leave.`,
      );
      // The saved day at once, so the page does not stand open while it is read again.
      client.setQueryData(
        queryKeys.classDay(unitKey(unit), saved.date, canMark),
        saved,
      );
      stopEditing();
      void client.invalidateQueries({ queryKey: ['attendance'] });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });

  const day = query.data;
  const marking = canMark && (!day?.saved || editing);
  const stopEditing = () => {
    setEditing(false);
    setMarks({});
    setReasons({});
  };
  const askChange = () =>
    Alert.alert(
      'Change attendance?',
      `${unit.label}, ${weekdayDay(
        date,
      )}: the attendance is already saved. Do you want to change it?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Change', onPress: () => setEditing(true) },
      ],
    );
  const pick = (s: SheetStudent, mark: Mark) => {
    if (mark === 'leave' && day?.canRecordLeave && !s.leave) {
      setLeaving({ id: s.id, name: s.name });
      return;
    }
    setMarks(m => ({ ...m, [s.id]: mark }));
  };
  const takeLeaveAway = (s: SheetStudent) =>
    Alert.alert(`Remove the leave of ${s.name}?`, undefined, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          if (s.leave?.id) {
            myClassApi
              .removeLeave(s.leave.id)
              .then(() => {
                setMarks(m => ({ ...m, [s.id]: 'present' }));
                void client.invalidateQueries({ queryKey: ['attendance'] });
              })
              .catch(e => showToast(apiErrorMessage(e), true));
          }
        },
      },
    ]);
  // The whole class is saved at once, so it is asked first, with the day and the counts to check.
  const askSave = (sheet: ClassDay) =>
    Alert.alert(
      'Are you sure?',
      `${unit.label}, ${weekdayDay(date)}: ${counts.present} present, ${
        counts.absent
      } absent, ${counts.late} late, ${counts.leave} on leave.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save', onPress: () => save.mutate(sheet) },
      ],
    );
  const changeDay = (next: string) => {
    setDate(next);
    stopEditing();
  };
  const statusOf = (s: SheetStudent): Mark | null =>
    marks[s.id] ?? (s.unmarked && !marking ? null : s.status);
  const taken = canMark || !!day?.saved;
  const counts: MarkCounts = { present: 0, absent: 0, late: 0, leave: 0 };
  if (day && taken) {
    for (const s of day.students) {
      const status = statusOf(s);
      if (status) {
        counts[status] += 1;
      }
    }
  }
  const noSchool = day?.holiday
    ? `Holiday: ${day.holiday.title}`
    : day && !taken && isSunday(day.date)
    ? 'Sunday: no school'
    : null;

  return (
    <>
      <Segments
        items={[
          { key: 'day', label: 'Day' },
          { key: 'register', label: 'Register' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'register' ? (
        <RegisterView
          classId={unit.classId}
          sectionId={unit.sectionId}
          teacher
        />
      ) : (
        <>
          <DayStepper date={date} today={today} onChange={changeDay} />
          {query.isPending ? (
            <>
              <Skeleton />
              <Skeleton />
            </>
          ) : !day ? (
            <ErrorCard
              error={query.error}
              onRetry={() => void query.refetch()}
            />
          ) : day.holiday || noSchool ? (
            <Note text={noSchool ?? ''} tone="sky" icon="cal" />
          ) : day.students.length === 0 ? (
            <EmptyCard icon="users" text="No child is in this class yet." />
          ) : (
            <>
              <Stats
                items={[
                  {
                    value: taken ? counts.present : '-',
                    label: 'Present',
                    tone: 'green',
                  },
                  {
                    value: taken ? counts.absent : '-',
                    label: 'Absent',
                    tone: 'red',
                  },
                  {
                    value: taken ? counts.late : '-',
                    label: 'Late',
                    tone: 'amber',
                  },
                  {
                    value: taken ? counts.leave : '-',
                    label: 'Leave',
                    tone: 'sky',
                  },
                ]}
              />
              {!taken && (
                <Note text="Attendance not taken for this day." tone="amber" />
              )}
              {canMark && !marking && (
                <AppButton
                  title="Change attendance"
                  icon="pencil"
                  ghost
                  onPress={askChange}
                />
              )}
              {marking && (
                <View style={styles.tools}>
                  <View style={styles.flex}>
                    <AppButton
                      title="Mark all present"
                      ghost
                      onPress={() => {
                        setMarks(
                          Object.fromEntries(
                            day.students.map(s => [
                              s.id,
                              statusOf(s) === 'leave' ? 'leave' : 'present',
                            ]),
                          ),
                        );
                        setReasons(
                          Object.fromEntries(day.students.map(s => [s.id, ''])),
                        );
                      }}
                    />
                  </View>
                  <View style={styles.flex}>
                    <AppButton
                      title="Reset"
                      ghost
                      onPress={() => {
                        setMarks({});
                        setReasons({});
                      }}
                    />
                  </View>
                </View>
              )}
              <Card style={styles.sheet}>
                {day.students.map(s => {
                  const status = taken ? statusOf(s) : null;
                  const [ink, soft] = status
                    ? tones[MARK_TONE[status]]
                    : tones.grey;
                  return (
                    <View key={s.id} style={styles.child}>
                      <View style={styles.childRow}>
                        <AppText
                          size={12}
                          weight={700}
                          color={colors.muted}
                          style={styles.roll}
                        >
                          {String(s.rollNumber ?? s.position ?? '').padStart(
                            2,
                            '0',
                          )}
                        </AppText>
                        <View style={styles.flex}>
                          <AppText size={13.5} weight={600} numberOfLines={1}>
                            {s.name}
                          </AppText>
                          <AppText size={11.5} color={colors.muted}>
                            {s.admissionNumber}
                          </AppText>
                        </View>
                        {marking ? (
                          <MarkButtons
                            student={s.name}
                            status={status}
                            onPick={m => pick(s, m)}
                          />
                        ) : (
                          <View
                            style={[styles.seenMark, { backgroundColor: soft }]}
                          >
                            <AppText size={12} weight={800} color={ink}>
                              {status ? MARK_LETTER[status] : '-'}
                            </AppText>
                          </View>
                        )}
                      </View>
                      {!marking && !!s.reason && status !== 'leave' && (
                        <AppText
                          size={12}
                          color={colors.muted}
                          style={styles.leaveLine}
                        >
                          {s.reason}
                        </AppText>
                      )}
                      {status === 'leave' && s.leave && (
                        <View style={styles.leaveLine}>
                          <AppText size={12} weight={700} color={tones.sky[0]}>
                            {`On leave ${leaveWords(s.leave)}`}
                          </AppText>
                          <AppText size={12} color={colors.muted}>
                            {[s.leave.reason, s.leave.appliedBy]
                              .filter(Boolean)
                              .join(' · ')}
                          </AppText>
                          {marking && s.leave.removable && (
                            <Pressable
                              onPress={() => takeLeaveAway(s)}
                              accessibilityRole="button"
                              accessibilityLabel={`Remove leave of ${s.name}`}
                              hitSlop={8}
                            >
                              <AppText
                                size={12}
                                weight={700}
                                color={colors.danger}
                              >
                                Remove leave
                              </AppText>
                            </Pressable>
                          )}
                        </View>
                      )}
                      {marking &&
                        (status === 'absent' || status === 'late') && (
                          <>
                            <TextInput
                              value={reasons[s.id] ?? s.reason ?? ''}
                              onChangeText={text =>
                                setReasons(r => ({ ...r, [s.id]: text }))
                              }
                              placeholder="Reason (optional)"
                              placeholderTextColor={colors.chevron}
                              accessibilityLabel={`Reason for ${s.name}`}
                              maxLength={200}
                              maxFontSizeMultiplier={1.3}
                              style={styles.reason}
                            />
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              keyboardShouldPersistTaps="handled"
                              contentContainerStyle={styles.reasonChips}
                            >
                              {REASONS[status].map(word => (
                                <Pressable
                                  key={word}
                                  onPress={() =>
                                    setReasons(r => ({ ...r, [s.id]: word }))
                                  }
                                  accessibilityRole="button"
                                  accessibilityLabel={`${word} for ${s.name}`}
                                  style={styles.reasonChip}
                                >
                                  <AppText
                                    size={11.5}
                                    weight={600}
                                    color={colors.muted}
                                  >
                                    {word}
                                  </AppText>
                                </Pressable>
                              ))}
                            </ScrollView>
                          </>
                        )}
                    </View>
                  );
                })}
              </Card>
              {marking && (
                <AppButton
                  title="Save attendance"
                  loading={save.isPending}
                  onPress={() => askSave(day)}
                />
              )}
              {marking && day.saved && (
                <AppButton
                  title="Cancel"
                  ghost
                  disabled={save.isPending}
                  onPress={stopEditing}
                />
              )}
            </>
          )}
        </>
      )}
      {leaving && (
        <LeaveWindow
          student={leaving.name}
          studentId={leaving.id}
          date={date}
          today={today}
          onClose={() => setLeaving(null)}
          onSaved={() => {
            setMarks(m => ({ ...m, [leaving.id]: 'leave' }));
            setLeaving(null);
            showToast(`Leave saved for ${leaving.name}.`);
            void client.invalidateQueries({ queryKey: ['attendance'] });
          }}
        />
      )}
    </>
  );
}

export function MyClassScreen({
  onBack,
  tab,
  initialView = 'students',
}: {
  onBack?: () => void;
  tab?: boolean;
  initialView?: View_;
}) {
  const user = useSession(st => st.user);
  // The server asks for it too: a teacher the school gave no timetable to does not see the tab.
  const mayTimetable = !!user && can(user, 'timetable.view', 'timetable.edit');
  const [chosen, setChosen] = useState<MyClassRef | null>(null);
  const [view, setView] = useState<View_>(initialView);
  const query = useQuery({
    queryKey: queryKeys.myClass(chosen ? unitKey(chosen) : ''),
    queryFn: () => myClassApi.roster(chosen),
    placeholderData: keepPreviousData,
  });
  const classes = query.data?.classes ?? [];
  const open = query.data?.open ?? null;

  return (
    <PageScreen
      title="My class"
      sub={open?.label}
      onBack={onBack}
      tab={tab}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : !query.data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : classes.length === 0 || !open ? (
        <EmptyCard icon="users" text="No class is given to you yet." />
      ) : (
        <>
          {classes.length > 1 && (
            <ClassChips
              allLabel={null}
              classes={classes.map(c => ({ id: unitKey(c), name: c.label }))}
              value={unitKey(open)}
              onChange={id =>
                setChosen(classes.find(c => unitKey(c) === id) ?? null)
              }
            />
          )}
          <Segments
            items={[
              { key: 'students', label: 'Students' },
              { key: 'attendance', label: 'Attendance' },
              ...(open.post
                ? [
                    { key: 'teachers' as const, label: 'Teachers' },
                    ...(mayTimetable
                      ? [{ key: 'timetable' as const, label: 'Time table' }]
                      : []),
                  ]
                : []),
            ]}
            value={view}
            onChange={setView}
          />
          {view === 'students' ? (
            <Students
              students={open.students}
              label={open.label}
              teacher={
                open.classTeacher
                  ? `${open.motherWay ? 'Mother teacher' : 'Class teacher'}: ${
                      open.classTeacher.name
                    }`
                  : null
              }
            />
          ) : view === 'timetable' && open.post && mayTimetable ? (
            <ClassTimeTable key={unitKey(open)} unit={open} />
          ) : view === 'teachers' && open.post ? (
            <TeachersView key={unitKey(open)} unit={open} />
          ) : (
            <Attendance
              key={unitKey(open)}
              unit={open}
              canMark={!!open.takesAttendance}
            />
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lead: { paddingHorizontal: 2 },
  call: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tones.green[1],
  },
  tools: { flexDirection: 'row', gap: 10 },
  sheet: { padding: 0, overflow: 'hidden' },
  child: {
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  childRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  roll: { minWidth: 22 },
  marks: { flexDirection: 'row', gap: 5 },
  markButton: {
    minWidth: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  seenMark: {
    width: 34,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leaveLine: { gap: 2, paddingLeft: 30 },
  reasonChips: { gap: 6 },
  reasonChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#f6f9ff',
  },
  reason: {
    ...font(400),
    fontSize: 13,
    color: colors.ink,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
});
