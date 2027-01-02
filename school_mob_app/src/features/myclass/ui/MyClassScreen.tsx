/** My class: the students of a class I hold or teach, and its attendance for the day. */
import React, { useState } from 'react';
import {
  ActivityIndicator,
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
  periodWords,
  seenLetter,
  type Mark,
  type MarkCounts,
} from '@/features/attendance/model';
import { GiveAttendance } from '@/features/attendance/ui/GiveAttendance';
import { RegisterView } from '@/features/attendance/ui/RegisterView';
import { useChatWithParent } from '@/features/chat/parent';
import { Avatar } from '@/features/students/ui/Avatar';
import { FacePhoto } from '@/shared/ui/FacePhoto';
import { FeatureGate } from '@/shared/ui/FeatureGate';
import { AppButton } from '@/shared/ui/AppButton';
import { askAbsent, askFirst } from '@/shared/ui/askFirst';
import { AppText } from '@/shared/ui/AppText';
import { DayStepper } from '@/shared/ui/DayStepper';
import { ClassChips, Segments } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { Card, ListRow, Note, Stats } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { useRootNavigation } from '@/navigation/routes';
import { myClassApi } from '../api';
import { LeaveWindow } from './LeaveWindow';
import { ClassTimeTable } from './ClassTimeTable';
import { TeachersView } from './TeachersView';
import {
  unitKey,
  type ClassDay,
  type Marks,
  MAX_PERIODS,
  REASONS,
  type MyClassRef,
  type SheetStudent,
} from '../model';
import { StudentTags, TaggedName } from '@/features/students/ui/StudentTags';

type View_ = 'students' | 'attendance' | 'teachers' | 'timetable';
type Unit = Pick<MyClassRef, 'classId' | 'sectionId'>;

const MARKS: { value: Mark; word: string }[] = [
  { value: 'present', word: 'Present' },
  { value: 'absent', word: 'Absent' },
  { value: 'late', word: 'Late' },
  { value: 'half_day', word: 'Half day' },
  { value: 'leave', word: 'Leave' },
];

const MARK_TONE = {
  present: 'green',
  absent: 'red',
  late: 'amber',
  half_day: 'violet',
  leave: 'sky',
} as const satisfies Record<Mark, keyof typeof tones>;

/** The two buttons stand side by side: a press between them must not be taken by the wrong one. */
const REACH_SLOP = { top: 8, bottom: 8, left: 4, right: 4 };

function Students({
  students,
  label,
  teacher,
  mayChat,
}: {
  students: {
    id: string;
    name: string;
    admissionNumber: string;
    place: { rollNumber: number | null } | null;
    primaryGuardian: { name: string; mobile: string | null } | null;
    photo?: string | null;
  }[];
  label: string;
  teacher: string | null;
  /** I am this class's own teacher: its parents are the ones I may write to (docs/chat.md). */
  mayChat: boolean;
}) {
  const { finding, chat } = useChatWithParent();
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
        const parent = s.primaryGuardian;
        const mobile = parent?.mobile;
        return (
          <ListRow
            key={s.id}
            lead={
              <FacePhoto
                photo={s.photo}
                name={s.name}
                fallback={<Avatar text={initialsOf(s.name)} />}
              />
            }
            title={s.name}
            beside={<StudentTags id={s.id} />}
            sub={[
              s.place?.rollNumber ? `Roll ${s.place.rollNumber}` : null,
              s.admissionNumber,
            ]
              .filter(Boolean)
              .join(' · ')}
            right={
              <View style={styles.reach}>
                {mayChat && parent ? (
                  <FeatureGate features={['chat']}>
                    <Pressable
                      onPress={() => chat(s)}
                      disabled={finding !== null}
                      hitSlop={REACH_SLOP}
                      accessibilityRole="button"
                      accessibilityLabel={`Chat with ${parent.name}, parent of ${s.name}`}
                      accessibilityState={{ busy: finding === s.id }}
                      style={[styles.call, styles.chat]}
                    >
                      {finding === s.id ? (
                        <ActivityIndicator size="small" color={tones.blue[0]} />
                      ) : (
                        <Icon name="chat" size={18} color={tones.blue[0]} />
                      )}
                    </Pressable>
                  </FeatureGate>
                ) : null}
                {mobile ? (
                  <Pressable
                    onPress={() =>
                      Linking.openURL(`tel:${mobile}`).catch(() =>
                        showToast('This phone cannot make the call.', true),
                      )
                    }
                    hitSlop={REACH_SLOP}
                    accessibilityRole="button"
                    accessibilityLabel={`Call ${parent?.name}`}
                    style={styles.call}
                  >
                    <Icon name="phone" size={18} color={tones.green[0]} />
                  </Pressable>
                ) : null}
              </View>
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
        // Late is present too: P stays lit beside L.
        const on =
          status === m.value || (status === 'late' && m.value === 'present');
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

function Attendance({
  unit,
  canMark: held,
  handed,
  only,
}: {
  unit: MyClassRef;
  canMark: boolean;
  /** I was handed this class's attendance for today. */
  handed?: boolean;
  /** Not one of my classes: only today's sheet, no other day and no register. */
  only?: boolean;
}) {
  const client = useQueryClient();
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const canMark = held || (!!handed && date === today);
  const [marks, setMarks] = useState<Marks>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  // A half day: the periods the child was there.
  const [periods, setPeriods] = useState<Record<string, number>>({});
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
      myClassApi.save(unit, date, day.students, marks, reasons, periods),
    onSuccess: saved => {
      const c = saved.counts;
      showToast(
        `${saved.label}: ${c.present} present, ${c.absent} absent, ${c.late} late, ${
          c.half_day ? `${c.half_day} half day, ` : ''
        }${c.leave} on leave.`,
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
    setPeriods({});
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
    const go = () => setMarks(m => ({ ...m, [s.id]: mark }));
    // Absent asks first, and so does taking Absent off for another mark (2027-01-01, the owner).
    const was = statusOf(s);
    if (was !== mark && (mark === 'absent' || was === 'absent')) {
      askAbsent(s.name, mark === 'absent', go);
    } else {
      go();
    }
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
  const askSave = (sheet: ClassDay) => {
    const unsaid = sheet.students.find(
      s => statusOf(s) === 'half_day' && !(periods[s.id] ?? s.periods),
    );
    if (unsaid) {
      showToast(`Choose how many periods ${unsaid.name} was there.`, true);
      return;
    }
    Alert.alert(
      'Are you sure?',
      `${unit.label}, ${weekdayDay(date)}: ${counts.present} present, ${
        counts.absent
      } absent, ${counts.late} late, ${
        counts.half_day ? `${counts.half_day} half day, ` : ''
      }${counts.leave} on leave.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save', onPress: () => save.mutate(sheet) },
      ],
    );
  };
  const changeDay = (next: string) => {
    setDate(next);
    stopEditing();
  };
  const statusOf = (s: SheetStudent): Mark | null =>
    marks[s.id] ?? (s.unmarked && !marking ? null : s.status);
  const taken = canMark || !!day?.saved;
  const counts: MarkCounts = {
    present: 0,
    absent: 0,
    late: 0,
    half_day: 0,
    leave: 0,
  };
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
      {!only && (
        <Segments
          items={[
            { key: 'day', label: 'Day' },
            { key: 'register', label: 'Register' },
          ]}
          value={mode}
          onChange={setMode}
        />
      )}
      {mode === 'register' ? (
        <RegisterView
          classId={unit.classId}
          sectionId={unit.sectionId}
          teacher
        />
      ) : (
        <>
          {only ? (
            // Today's sheet only: no other day to step to, and the day being marked is still said.
            <Card>
              <View style={styles.today}>
                <Icon name="cal" size={16} color={colors.link} />
                <AppText size={14} weight={700}>
                  {weekdayDay(today)}
                </AppText>
              </View>
            </Card>
          ) : (
            <DayStepper date={date} today={today} onChange={changeDay} />
          )}
          {day?.handOver && (
            <GiveAttendance
              unit={unit}
              date={day.date}
              given={day.handOver.given}
              canChange
            />
          )}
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
                  ...(counts.half_day
                    ? [
                        {
                          value: counts.half_day,
                          label: 'Half day',
                          tone: 'violet' as const,
                        },
                      ]
                    : []),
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
                        const go = () => {
                          setMarks(
                            Object.fromEntries(
                              day.students.map(s => [
                                s.id,
                                statusOf(s) === 'leave' ? 'leave' : 'present',
                              ]),
                            ),
                          );
                          setReasons(
                            Object.fromEntries(
                              day.students.map(s => [s.id, '']),
                            ),
                          );
                          setPeriods({});
                        };
                        if (counts.absent + counts.late + counts.half_day > 0) {
                          askFirst(
                            'Every child except those on leave will be marked present. The absent, late and half day marks are lost.',
                            'Yes, all present',
                            go,
                          );
                        } else {
                          go();
                        }
                      }}
                    />
                  </View>
                  <View style={styles.flex}>
                    <AppButton
                      title="Reset"
                      ghost
                      onPress={() => {
                        const go = () => {
                          setMarks({});
                          setReasons({});
                          setPeriods({});
                        };
                        if (
                          [marks, reasons, periods].some(
                            typed => Object.keys(typed).length > 0,
                          )
                        ) {
                          askFirst(
                            'What you marked here and did not save will be lost.',
                            'Yes, reset',
                            go,
                            { danger: true },
                          );
                        } else {
                          go();
                        }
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
                          <TaggedName id={s.id}>
                            <AppText size={13.5} weight={600} numberOfLines={1}>
                              {s.name}
                            </AppText>
                          </TaggedName>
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
                              {status ? seenLetter(status) : '-'}
                            </AppText>
                          </View>
                        )}
                      </View>
                      {!marking &&
                        status !== 'leave' &&
                        !!(s.reason || (status === 'half_day' && s.periods)) && (
                          <AppText
                            size={12}
                            color={colors.muted}
                            style={styles.leaveLine}
                          >
                            {[
                              status === 'half_day'
                                ? periodWords(s.periods)
                                : '',
                              s.reason,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </AppText>
                        )}
                      {marking && status === 'half_day' && (
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          keyboardShouldPersistTaps="handled"
                          contentContainerStyle={styles.periodChips}
                        >
                          <AppText
                            size={11.5}
                            weight={700}
                            color={colors.muted}
                          >
                            Periods
                          </AppText>
                          {Array.from(
                            { length: MAX_PERIODS },
                            (_, i) => i + 1,
                          ).map(n => {
                            const on = (periods[s.id] ?? s.periods) === n;
                            return (
                              <Pressable
                                key={n}
                                onPress={() =>
                                  setPeriods(p => ({ ...p, [s.id]: n }))
                                }
                                accessibilityRole="button"
                                accessibilityLabel={`${periodWords(n)} for ${
                                  s.name
                                }`}
                                accessibilityState={{ selected: on }}
                                style={[styles.period, on && styles.periodOn]}
                              >
                                <AppText
                                  size={12}
                                  weight={800}
                                  color={on ? tones.violet[0] : colors.muted}
                                >
                                  {n}
                                </AppText>
                              </Pressable>
                            );
                          })}
                        </ScrollView>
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
                        (status === 'absent' ||
                          status === 'late' ||
                          status === 'half_day') && (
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
  asked = null,
}: {
  onBack?: () => void;
  tab?: boolean;
  initialView?: View_;
  /** The class it opens on (a pressed notification); my first one when none is given. */
  asked?: Unit | null;
}) {
  const user = useSession(st => st.user);
  const navigation = useRootNavigation();
  // The server asks for it too: a teacher the school gave no timetable to does not see the tab.
  const mayTimetable = !!user && can(user, 'timetable.view', 'timetable.edit');
  const [chosen, setChosen] = useState<Unit | null>(asked);
  const [openView, setView] = useState<View_>(initialView);
  const query = useQuery({
    queryKey: queryKeys.myClass(chosen ? unitKey(chosen) : ''),
    queryFn: () =>
      myClassApi.roster(chosen).catch(e => {
        // The class it is about is not mine any more, or was only handed to me for a day: my own classes, and what is handed to me.
        if (chosen && asked && unitKey(chosen) === unitKey(asked)) {
          return myClassApi.roster(null);
        }
        throw e;
      }),
    placeholderData: keepPreviousData,
  });
  const classes = query.data?.classes ?? [];
  const open = query.data?.open ?? null;
  const handed = query.data?.given ?? [];
  // A class handed to me today that is not one of mine has a chip too, and only its sheet.
  const extra = handed.filter(
    g => !classes.some(c => unitKey(c) === unitKey(g)),
  );
  const [extraKey, setExtraKey] = useState(asked ? unitKey(asked) : null);
  // Opened to take attendance by a teacher who takes none of their own class: the class handed to them is the one meant.
  const toHanded =
    classes.length === 0 ||
    (initialView === 'attendance' && !chosen && !open?.takesAttendance);
  const extraOpen =
    extra.find(g => unitKey(g) === extraKey) ??
    (toHanded ? extra[0] : undefined);
  const chips = [...classes, ...extra];
  const shown = extraOpen ?? open;
  const pickClass = (id: string | null) => {
    if (extra.some(g => unitKey(g) === id)) {
      setExtraKey(id);
      return;
    }
    setExtraKey(null);
    setChosen(classes.find(c => unitKey(c) === id) ?? null);
  };
  const views: { key: View_; label: string }[] = [
    { key: 'students', label: 'Students' },
    { key: 'attendance', label: 'Attendance' },
    ...(open?.post
      ? [
          { key: 'teachers' as const, label: 'Teachers' },
          ...(mayTimetable
            ? [{ key: 'timetable' as const, label: 'Time table' }]
            : []),
        ]
      : []),
  ];
  // A class I only teach a subject in has no Teachers and no Time table.
  const view = views.some(v => v.key === openView) ? openView : 'students';
  const classChips = chips.length > 1 && shown && (
    <ClassChips
      allLabel={null}
      classes={chips.map(c => ({ id: unitKey(c), name: c.label }))}
      value={unitKey(shown)}
      onChange={pickClass}
    />
  );

  return (
    <PageScreen
      title="My class"
      sub={shown?.label}
      onBack={onBack}
      tab={tab}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      <TopOn
        value={`${view}-${extraKey ?? ''}-${chosen ? unitKey(chosen) : ''}`}
      />
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : !query.data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : extraOpen ? (
        <>
          {classChips}
          <Attendance
            key={unitKey(extraOpen)}
            unit={{ ...extraOpen, post: null, subjects: [] }}
            canMark={false}
            handed
            only
          />
        </>
      ) : classes.length === 0 || !open ? (
        <EmptyCard icon="users" text="No class is given to you yet." />
      ) : (
        <>
          {classChips}
          <Segments items={views} value={view} onChange={setView} />
          {/* The class teacher's (and helper's) classes: who takes which subject. A subject teacher has no say; a helper only reads (the server's answer). */}
          {view === 'students' && open.post && (
            <AppButton
              title="Student subjects"
              icon="book"
              ghost
              onPress={() =>
                navigation.navigate('StudentSubjects', {
                  classId: open.classId,
                  sectionId: open.sectionId,
                  label: open.label,
                })
              }
            />
          )}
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
              mayChat={
                open.post === 'class_teacher' || open.post === 'mother_teacher'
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
              handed={handed.some(g => unitKey(g) === unitKey(open))}
            />
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  today: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lead: { paddingHorizontal: 2 },
  reach: { flexDirection: 'row', gap: 8 },
  chat: { backgroundColor: tones.blue[1] },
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
  marks: { flexDirection: 'row', gap: 4 },
  markButton: {
    minWidth: 30,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  periodChips: { gap: 6, alignItems: 'center', paddingLeft: 30 },
  period: {
    minWidth: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  periodOn: {
    backgroundColor: tones.violet[1],
    borderColor: tones.violet[0],
  },
  seenMark: {
    minWidth: 34,
    paddingHorizontal: 4,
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
