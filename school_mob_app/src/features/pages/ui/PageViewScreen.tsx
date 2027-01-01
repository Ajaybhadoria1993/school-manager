/** One screen for every page that shows the school's data: tabs, day, search, figures, rows. */
import { useFeaturesOff } from '@/core/features/features';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, tones } from '@/core/theme/theme';
import { useSession } from '@/core/session/sessionStore';
import { periodOf, upTo, type Period } from '@/core/utils/dateRange';
import { todayInIndia } from '@/core/utils/dates';
import { canOnSchool, FULL_ACCESS_ROLES } from '@/core/utils/permissions';
import { openRoute, useRootNavigation } from '@/navigation/routes';
import { FeeAccountBlock } from '@/features/accounts/ui/FeeAccountParts';
import { PaperCard } from '@/features/exams/ui/PaperCard';
import { TimingCard } from '@/features/timetable/ui/TimingCard';
import { PaperButtons } from '@/features/accounts/ui/PaperButtons';
import { Avatar } from '@/features/students/ui/Avatar';
import { StudentTags } from '@/features/students/ui/StudentTags';
import { FacePhoto } from '@/shared/ui/FacePhoto';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AskWindow, type AskSpec } from '@/shared/ui/AskWindow';
import { BarChart } from '@/shared/ui/BarChart';
import { DateFilter } from '@/shared/ui/DateFilter';
import { DayStepper } from '@/shared/ui/DayStepper';
import { ClassChips, SearchBox, Segments } from '@/shared/ui/filters';
import { FilterCards } from '@/shared/ui/FilterCards';
import {
  Card,
  Chevron,
  ListRow,
  Note,
  Pill,
  SectionTitle,
  Stats,
} from '@/shared/ui/kit';
import { HeaderButton, PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { PAGES } from '../registry';
import { PersonMarkStrip } from './PersonMarkStrip';
import { rupees } from '../format';
import type { PageAction, PPick, PRow, PView, RowAction } from '../types';

const matches = (row: PRow, words: string) =>
  !words ||
  `${row.title} ${row.sub ?? ''} ${row.tag ?? ''}`
    .toLowerCase()
    .includes(words);

/** A row that opens another screen (a marks sheet, a letter, a day's class work): the only kind that needs the navigator. */
function MarksRow({ row }: { row: PRow }) {
  const navigation = useRootNavigation();
  const user = useSession(s => s.user);
  // Buttons under the row (a class teacher's Publish): the same rule as everywhere, a teacher's own work needs no school permission.
  const under = (row.under ?? []).filter(
    a =>
      user &&
      (a.own || canOnSchool(user, ...a.needs)) &&
      !(a.notHeads && FULL_ACCESS_ROLES.includes(user.role)),
  );
  // Sending results to the parent app is for the school, and whoever it gave the permission (the server's rule too).
  const sending =
    row.sendToParents && user && canOnSchool(user, 'exams.release')
      ? row.sendToParents
      : null;
  return (
    <View style={styles.rowBox}>
      <ListRow
        title={row.title}
        beside={row.studentId ? <StudentTags id={row.studentId} /> : undefined}
        of={row.of}
        day={row.day}
        sub={row.sub}
        right={
          row.tag ? (
            <>
              <Pill text={row.tag} tone={row.tone ?? 'blue'} />
              {(row.marks ||
                row.classTest ||
                row.subjectResult ||
                row.studentResult) && <Chevron />}
            </>
          ) : undefined
        }
        onPress={() =>
          row.classTest
            ? navigation.navigate('ClassTestMarks', row.classTest)
            : row.marks
            ? navigation.navigate('ExamMarks', row.marks)
            : row.subjectResult
            ? navigation.navigate('SubjectResult', row.subjectResult)
            : row.studentResult
            ? navigation.navigate('StudentResult', row.studentResult)
            : row.reportCards
            ? navigation.navigate('ReportCards', row.reportCards)
            : row.marksheet
            ? navigation.navigate('Marksheet', row.marksheet)
            : row.timetable
            ? navigation.navigate('ClassTimetable', row.timetable)
            : row.exam
            ? navigation.navigate('ExamTimetable', row.exam)
            : row.diary
            ? navigation.navigate('DiaryRead', row.diary)
            : row.classFees
            ? navigation.navigate('ClassFees', row.classFees)
            : row.letter && navigation.navigate('Letter', row.letter)
        }
      />
      {sending && (
        <AppButton
          title="Send to parent app"
          icon="send"
          ghost
          onPress={() => navigation.navigate('SendToParents', sending)}
        />
      )}
      {under.length > 0 && <ActionButtons actions={under} />}
    </View>
  );
}

/** Opens the page's Approve or Decline window. The page keeps it, not the row: an answered row leaves the list while its window still offers what is next. */
const Decide = createContext<(spec: AskSpec) => void>(() => undefined);

/** Approve or Decline a leave the signed-in person may answer, each in its window; the server checks it again. */
function DecideButtons({ decide }: { decide: NonNullable<PRow['decide']> }) {
  const open = useContext(Decide);
  return (
    <View style={styles.decide}>
      <View style={styles.half}>
        <AppButton
          title="Approve"
          icon="check"
          onPress={() => open(decide('approved'))}
        />
      </View>
      <View style={styles.half}>
        <AppButton
          title="Decline"
          ghost
          onPress={() => open(decide('declined'))}
        />
      </View>
    </View>
  );
}

function DecideWindow({
  spec,
  onClose,
}: {
  spec: AskSpec;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const navigation = useRootNavigation();
  return (
    <AskWindow
      spec={spec}
      onClose={onClose}
      onNext={to => openRoute(navigation, to)}
      // The numbers beside the list, the day's attendance, and the class timetables that say who is on leave.
      onDone={() => {
        void client.invalidateQueries({ queryKey: ['attendance'] });
        void client.invalidateQueries({ queryKey: ['myclass'] });
        void client.invalidateQueries({ queryKey: ['timetable'] });
      }}
    />
  );
}

/** A student's fee row, opened: take a payment; the fees asked, receipts sent again, a cheque cleared or bounced, a late fine let go. */
function CollectBlock({ collect }: { collect: NonNullable<PRow['collect']> }) {
  const navigation = useRootNavigation();
  return (
    <>
      <AppButton
        title="Collect fee"
        icon="rupee"
        onPress={() => navigation.navigate('CollectFee', collect)}
      />
      <AppButton
        title="Open all fees"
        icon="card"
        ghost
        onPress={() =>
          navigation.navigate('StudentFees', {
            studentId: collect.studentId,
            name: collect.name,
          })
        }
      />
      <FeeAccountBlock studentId={collect.studentId} mobile={collect.mobile} />
    </>
  );
}

/** A window that asks and saves, opened by a button; what it needs is read first when the button is pressed. */
function useAsking() {
  const [spec, setSpec] = useState<AskSpec | null>(null);
  const [opening, setOpening] = useState(false);
  const open = async (ask: () => AskSpec | Promise<AskSpec>) => {
    setOpening(true);
    try {
      setSpec(await ask());
    } catch (e) {
      showToast(apiErrorMessage(e), true);
    } finally {
      setOpening(false);
    }
  };
  return {
    opening,
    open,
    window: spec ? (
      <AskWindow spec={spec} onClose={() => setSpec(null)} />
    ) : null,
  };
}

/** The buttons that change the opened record, for whoever may. */
export function ActionButtons({ actions }: { actions: RowAction[] }) {
  const { open, opening, window } = useAsking();
  const navigation = useRootNavigation();
  const off = useFeaturesOff();
  const client = useQueryClient();
  const run = useMutation({
    mutationFn: (a: RowAction) => a.run!(),
    onSuccess: said => {
      if (said) {
        showToast(said);
        void client.invalidateQueries({ queryKey: ['page'] });
      }
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });
  return (
    <>
      {actions.map(a => (
        <AppButton
          key={a.label}
          title={a.label}
          icon={a.icon}
          ghost
          disabled={
            opening || run.isPending || !!a.features?.some(f => off.includes(f))
          }
          loading={run.isPending && run.variables?.label === a.label}
          onPress={() =>
            a.go
              ? openRoute(navigation, a.go)
              : a.ask
              ? void open(a.ask)
              : run.mutate(a)
          }
        />
      ))}
      {window}
    </>
  );
}

const ring = (mobile: string) =>
  void Linking.openURL(`tel:${mobile.replace(/\D/g, '').slice(-10)}`);

function Row({ row }: { row: PRow }) {
  const [open, setOpen] = useState(false);
  const navigation = useRootNavigation();
  const user = useSession(s => s.user);
  const lazy = useQuery({
    queryKey: ['page', 'lazy', row.lazy?.key],
    queryFn: () => row.lazy?.load() ?? Promise.resolve([]),
    enabled: open && !!row.lazy,
  });
  if (
    row.classTest ||
    row.marks ||
    row.subjectResult ||
    row.studentResult ||
    row.reportCards ||
    row.marksheet ||
    row.letter ||
    row.diary ||
    row.timetable ||
    row.classFees ||
    row.exam
  ) {
    return <MarksRow row={row} />;
  }
  // A teacher's own paper is a card with its buttons on it, nothing to open first.
  if (row.chapters) {
    return <PaperCard row={row} chapters={row.chapters} />;
  }
  if (row.timing) {
    return <TimingCard card={row.timing} />;
  }
  // What is read on opening: lines, or lines with charts above them.
  const read = lazy.data ?? [];
  const details = [
    ...(row.details ?? []),
    ...(Array.isArray(read) ? read : read.lines),
  ];
  const charts = Array.isArray(read) ? [] : read.charts;
  const letters =
    row.makeLetter?.kinds.length && user && canOnSchool(user, 'letters.manage')
      ? row.makeLetter
      : null;
  const docs =
    row.documents && user && canOnSchool(user, ...row.documents.needs)
      ? row.documents
      : null;
  const sessionAttendance =
    row.attendance && user && canOnSchool(user, ...row.attendance.needs)
      ? row.attendance
      : null;
  const collects =
    row.collect && user && canOnSchool(user, 'fees.collect')
      ? row.collect
      : null;
  const pays =
    row.pay && user && canOnSchool(user, 'payroll.manage') ? row.pay : null;
  const allowed = (list: RowAction[] = []) =>
    list.filter(
      a =>
        user &&
        (a.own || canOnSchool(user, ...a.needs)) &&
        !(a.notHeads && FULL_ACCESS_ROLES.includes(user.role)),
    );
  const actions = allowed(row.actions);
  const under = allowed(row.under);
  const admit =
    row.admit &&
    user &&
    canOnSchool(user, 'students.add') &&
    canOnSchool(user, 'inquiries.manage')
      ? row.admit
      : null;
  // Who added and changed this record (docs/history.md), for whom the school lets see it.
  const history =
    user?.tenantId &&
    canOnSchool(user, 'history.view') &&
    /^[a-f\d]{24}$/i.test(row.id)
      ? row.id
      : null;
  // The card that opens under the row, when it has something in it (a row with only the marks opens to them alone).
  const hasCard = !!(
    row.picture ||
    details.length ||
    docs ||
    sessionAttendance ||
    letters ||
    row.lazy ||
    row.paper ||
    collects ||
    pays ||
    actions.length ||
    row.call ||
    row.fees ||
    admit ||
    history
  );
  return (
    <View style={styles.rowBox}>
      <ListRow
        lead={
          row.lead ? (
            <FacePhoto
              photo={row.photo}
              name={row.photoName ?? row.title}
              authed={row.photoAuthed}
              fallback={<Avatar text={row.lead} />}
            />
          ) : undefined
        }
        title={row.title}
        beside={row.studentId ? <StudentTags id={row.studentId} /> : undefined}
        sub={row.sub}
        bar={row.bar}
        right={
          row.tag ? (
            <Pill text={row.tag} tone={row.tone ?? 'blue'} />
          ) : undefined
        }
        onPress={
          row.pickupOf && user && canOnSchool(user, 'pickup.release')
            ? () => navigation.navigate('Pickup', { studentId: row.pickupOf })
            : hasCard || row.personMarks
            ? () => setOpen(!open)
            : undefined
        }
      />
      {row.decide && <DecideButtons decide={row.decide} />}
      {/* P · A · L · H · Lv open with the name (2026-12-28, the owner): the list stays short. */}
      {open && row.personMarks && <PersonMarkStrip marks={row.personMarks} />}
      {under.length > 0 && <ActionButtons actions={under} />}
      {open && charts.map(c => <BarChart key={c.title} {...c} />)}
      {open && hasCard && (
        <Card style={styles.details}>
          {row.picture && (
            <View style={styles.picture}>
              <FacePhoto
                photo={row.picture.photo}
                name={row.picture.name}
                authed={row.picture.authed}
                size={120}
                fallback={null}
              />
            </View>
          )}
          {details.map(([label, value], i) => (
            <View key={`${i}:${label}`} style={styles.detail}>
              <AppText size={12} color={colors.muted} style={styles.label}>
                {label}
              </AppText>
              <AppText size={13} weight={600} style={styles.value} selectable>
                {value}
              </AppText>
            </View>
          ))}
          {lazy.isPending && row.lazy && open && (
            <AppText size={12} color={colors.muted}>
              Reading…
            </AppText>
          )}
          {lazy.isError && (
            <AppText size={12} color={colors.danger}>
              {apiErrorMessage(lazy.error)}
            </AppText>
          )}
          {letters?.kinds.map(kind => (
            <AppButton
              key={kind}
              title={
                kind === 'joining'
                  ? 'Make joining letter'
                  : 'Make experience letter'
              }
              icon="mail"
              onPress={() =>
                navigation.navigate('MakeLetter', {
                  type: letters.type,
                  personId: letters.personId,
                  kind,
                })
              }
            />
          ))}
          {row.call && (
            <AppButton
              title={`Call ${row.call}`}
              icon="phone"
              onPress={() => ring(row.call!)}
            />
          )}
          {admit &&
            // One Admit for each child still to be admitted, by name when the family asked about more than one.
            ((admit.children?.length ?? 0) > 1 ? (
              admit.children!.map(c => (
                <AppButton
                  key={c.id}
                  title={`Admit ${c.name}`}
                  icon="userplus"
                  onPress={() =>
                    navigation.navigate('AdmitStudent', {
                      inquiryId: admit.inquiryId,
                      inquiryChildId: c.id,
                    })
                  }
                />
              ))
            ) : (
              <AppButton
                title="Admit"
                icon="userplus"
                onPress={() =>
                  navigation.navigate('AdmitStudent', {
                    inquiryId: admit.inquiryId,
                    inquiryChildId: admit.children?.[0]?.id,
                  })
                }
              />
            ))}
          {actions.length > 0 && <ActionButtons actions={actions} />}
          {row.fees && (
            <AppButton
              title="Open fees"
              icon="rupee"
              ghost
              onPress={() => navigation.navigate('StudentFees', row.fees!)}
            />
          )}
          {row.paper && <PaperButtons paper={row.paper} />}
          {pays && (
            <AppButton
              title={`Pay ${rupees(pays.net)}`}
              icon="rupee"
              onPress={() => navigation.navigate('PaySalary', pays)}
            />
          )}
          {collects && <CollectBlock collect={collects} />}
          {history && (
            <AppButton
              title="History"
              icon="history"
              ghost
              onPress={() =>
                navigation.navigate('History', {
                  label: row.title,
                  record: history,
                })
              }
            />
          )}
          {sessionAttendance && (
            <AppButton
              title="Attendance"
              icon="cal"
              ghost
              onPress={() =>
                navigation.navigate('AttendanceSummary', {
                  kind: sessionAttendance.kind,
                  id: sessionAttendance.id,
                  name: sessionAttendance.name,
                })
              }
            />
          )}
          {docs && (
            <AppButton
              title="Documents"
              icon="folder"
              ghost
              onPress={() =>
                navigation.navigate('PersonDocuments', {
                  base: docs.base,
                  files: docs.files,
                  name: docs.name,
                })
              }
            />
          )}
        </Card>
      )}
    </View>
  );
}

/** The button above a page (Add expense, Make slips): opens a screen, or does one thing and says what happened. */
function ActionButton({
  action,
  header,
}: {
  action: PageAction;
  /** Beside the title. */
  header?: boolean;
}) {
  const { open, opening, window } = useAsking();
  const navigation = useRootNavigation();
  const client = useQueryClient();
  const user = useSession(s => s.user);
  const run = useMutation({
    mutationFn: () => action.run!(),
    onSuccess: said => {
      // '' is "they changed their mind" (a photo not taken): nothing to say or read again.
      if (said) {
        showToast(said);
        void client.invalidateQueries({ queryKey: ['page'] });
      }
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });
  if (
    !user ||
    !(
      action.anyone ||
      (action.teacherOwn
        ? user.role === 'teacher'
        : canOnSchool(user, ...action.needs))
    ) ||
    (action.notHeads && FULL_ACCESS_ROLES.includes(user.role))
  ) {
    return null;
  }
  if (action.ask) {
    const press = () => void open(action.ask!);
    return (
      <>
        {header ? (
          <HeaderButton
            label={action.label}
            icon={action.icon}
            onPress={press}
          />
        ) : (
          <AppButton
            title={action.label}
            icon={action.icon}
            ghost
            loading={opening}
            onPress={press}
          />
        )}
        {window}
      </>
    );
  }
  if (header && action.run) {
    return (
      <HeaderButton
        label={action.label}
        icon={action.icon}
        onPress={() => !run.isPending && run.mutate()}
      />
    );
  }
  // A screen to open sits beside the title; a thing done here (Make slips) stays above the list, where its longer words fit.
  return action.route ? (
    <HeaderButton
      label={action.label}
      icon={action.icon}
      onPress={() =>
        action.params
          ? navigation.navigate(action.route!, action.params as never)
          : navigation.navigate(action.route!)
      }
    />
  ) : (
    <AppButton
      title={action.label}
      icon={action.icon}
      loading={run.isPending}
      onPress={() => run.mutate()}
    />
  );
}

/** One server filter: its choices are read once and shown as chips. */
function Pick({
  pick,
  page,
  value,
  count,
  onChange,
}: {
  pick: PPick;
  page: string;
  value: string | null;
  /** The number on a choice; null: on the first chip. */
  count: (id: string | null) => number | undefined;
  onChange: (id: string | null) => void;
}) {
  const choices = useQuery({
    queryKey: ['page', page, 'pick', pick.key],
    queryFn: pick.load,
  });
  return choices.data?.length ? (
    <ClassChips
      classes={choices.data}
      value={value}
      allLabel={pick.all}
      count={count}
      onChange={onChange}
    />
  ) : null;
}

function Body({
  view,
  words,
  only,
}: {
  view: PView;
  words: string;
  only: Record<string, string | null>;
}) {
  const picked = Object.entries(only).filter(([, v]) => v !== null);
  const sections = view.sections.map(section => ({
    ...section,
    rows: section.rows.filter(
      r => matches(r, words) && picked.every(([key, v]) => r.only?.[key] === v),
    ),
  }));
  // With a filter on, a group with nothing left in it is not named.
  const shown = picked.length
    ? sections.filter(s => s.rows.length > 0)
    : sections;
  return (
    <>
      {view.note ? (
        <Note
          text={view.note}
          tone={view.noteDone ? 'green' : 'sky'}
          icon={view.noteDone ? 'check' : 'file'}
        />
      ) : null}
      {view.stats ? <Stats items={view.stats} /> : null}
      {view.charts?.map(c => (
        <BarChart key={c.title} {...c} />
      ))}
      {shown.length === 0 ? (
        <EmptyCard
          icon="file"
          text={(!words && view.none) || 'Nothing matches.'}
        />
      ) : null}
      {shown.map((section, i) => {
        const { rows } = section;
        return (
          <React.Fragment key={section.title ?? i}>
            {section.title ? <SectionTitle title={section.title} /> : null}
            {rows.length === 0
              ? section.empty !== '' && (
                  <EmptyCard
                    icon="file"
                    text={
                      words
                        ? 'Nothing matches.'
                        : section.empty ?? 'Nothing here yet.'
                    }
                  />
                )
              : rows.map(row => <Row key={row.id} row={row} />)}
          </React.Fragment>
        );
      })}
    </>
  );
}

export function PageViewScreen({
  title,
  tab: askedTab,
  date: askedDate,
  onBack,
}: {
  title: string;
  /** The tab and the day it opens on (a pressed notification); its first tab and today when none is given. */
  tab?: string;
  date?: string;
  onBack?: () => void;
}) {
  const def = PAGES[title];
  const today = todayInIndia();
  const [tab, setTab] = useState(
    () =>
      (def?.tabs?.find(t => t.key === askedTab) ?? def?.tabs?.[0])?.key ?? '',
  );
  const [date, setDate] = useState(askedDate ?? today);
  const [period, setPeriod] = useState<Period | null>(() => {
    if (askedDate) {
      return periodOf('day', askedDate);
    }
    const start = def?.range?.start ?? 'day';
    return start === 'all' ? null : periodOf(start, today);
  });
  const { from, to } = !period
    ? { from: '', to: '' }
    : def?.range?.noFuture
    ? upTo(period, today)
    : period;
  const [find, setFind] = useState('');
  // A page the server searches is asked once the typing has stopped.
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setTyped(find.trim()), 400);
    return () => clearTimeout(timer);
  }, [find]);
  const search = def?.serverSearch ? typed : '';
  const [picked, setPicked] = useState<string | null>(null);
  const [only, setOnly] = useState<Record<string, string | null>>({});
  const [chosen, setChosen] = useState<Record<string, string | null>>({});
  const [deciding, setDeciding] = useState<AskSpec | null>(null);

  const choices = useQuery({
    queryKey: ['page', title, 'choices'],
    queryFn: () => def.choices!(),
    enabled: !!def?.choices,
  });
  const counts = useQuery({
    queryKey: def?.counts?.key ?? ['page', title, 'counts'],
    queryFn: () => def.counts!.load(),
    enabled: !!def?.counts,
  });
  const choice = picked ?? choices.data?.[0]?.id ?? null;
  const ready = !def?.choices || choices.isSuccess;

  const query = useInfiniteQuery({
    queryKey: ['page', title, tab, date, choice, search, from, to, chosen],
    queryFn: ({ pageParam }) =>
      def.load({
        tab,
        date,
        from,
        to,
        choice,
        page: pageParam,
        picked: chosen,
        search,
      }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      last.hasMore ? pages.length + 1 : undefined,
    enabled: !!def && ready,
  });

  if (!def) {
    return (
      <PageScreen title={title} onBack={onBack}>
        <EmptyCard icon="clock" text="This page is not in the app." />
      </PageScreen>
    );
  }

  const reload = () => {
    if (def.choices) {
      void choices.refetch();
    }
    if (def.counts) {
      void counts.refetch();
    }
    void query.refetch();
  };

  const pages = query.data?.pages ?? [];
  const first = pages[0];
  const view: PView | undefined = first && {
    ...first,
    sections: first.sections.map((s, i) =>
      i === 0
        ? { ...s, rows: pages.flatMap(p => p.sections[0]?.rows ?? []) }
        : s,
    ),
  };
  const failed = choices.isError ? choices : query;
  const loading = !view && !failed.isError;
  const acts = [
    def.action?.({
      tab,
      date,
      from,
      to,
      choice,
      page: 1,
      picked: chosen,
    }) ?? [],
  ].flat();
  // The first one sits beside the title, unless it is a thing done here (Make slips).
  const top = acts[0] && (!acts[0].run || acts[0].beside) ? acts[0] : null;
  const below = top ? acts.slice(1) : acts;
  const ranged = !!def.range && (def.range.on?.(tab) ?? true);
  const dayed = !!def.day && (def.day.on?.(tab) ?? true);
  const picks = def.picks?.(tab) ?? [];
  // Something above the first list that keeps its title clear of the header.
  const showChoices = !!def.choices && (choices.data?.length ?? 0) > 0;
  const filters = view?.filters ?? [];
  /** The rows a card stands for, under what the other filters have on (the class). */
  const countUnder = (key: string, id: string) =>
    (view?.sections ?? [])
      .flatMap(s => s.rows)
      .filter(r =>
        Object.entries({ ...filtered, [key]: id }).every(
          ([k, v]) => v === null || r.only?.[k] === v,
        ),
      ).length;
  const searchWords = def.searchOn?.(tab) === false ? undefined : def.search;
  // What is on in each filter: one that is not among the choices any more (another exam) falls back.
  const filtered = Object.fromEntries(
    filters.map(f => [
      f.key,
      f.choices.find(c => c.id === only[f.key])?.id ??
        (f.all === undefined && !f.cards ? f.choices[0]?.id ?? null : null),
    ]),
  );
  const hasTabs = (def.tabs?.length ?? 0) > 1;
  const hasTop =
    hasTabs ||
    filters.length > 0 ||
    dayed ||
    ranged ||
    !!searchWords ||
    showChoices ||
    !!view?.note ||
    !!view?.stats;

  return (
    <PageScreen
      title={def.title}
      sub={def.sub}
      onBack={onBack}
      action={
        top ? <ActionButton key={top.label} action={top} header /> : undefined
      }
      refreshing={query.isRefetching && !query.isFetchingNextPage}
      onRefresh={reload}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) {
          void query.fetchNextPage({ cancelRefetch: false });
        }
      }}
    >
      <TopOn value={`${tab}-${picked ?? ''}`} />
      {/* Chips first on the page would touch the header: they get the same room as a bare list. */}
      {(!hasTop || (!hasTabs && (showChoices || filters.length > 0))) && (
        <View style={styles.top} />
      )}
      {def.tabs && def.tabs.length > 1 && (
        <Segments
          items={def.tabs.map(t => ({ ...t, count: counts.data?.[t.key] }))}
          value={tab}
          onChange={setTab}
        />
      )}
      {showChoices && (
        <ClassChips
          classes={choices.data ?? []}
          value={choice}
          onChange={id => setPicked(id)}
          allLabel={null}
        />
      )}
      {filters.map(f => {
        const choose = (id: string | null) =>
          setOnly(now => ({ ...now, [f.key]: id }));
        return f.cards ? (
          <FilterCards
            key={f.key}
            items={f.choices.map(c => ({
              id: c.id,
              name: c.name,
              tone: c.tone ?? 'blue',
              count: countUnder(f.key, c.id),
            }))}
            value={filtered[f.key]}
            onChange={choose}
          />
        ) : (
          <ClassChips
            key={f.key}
            classes={f.choices}
            value={filtered[f.key]}
            allLabel={f.all ?? null}
            onChange={choose}
          />
        );
      })}
      {def.day && dayed && (
        <DayStepper
          date={date}
          today={today}
          future={def.day.future}
          onChange={setDate}
        />
      )}
      {def.range && ranged && (
        <DateFilter
          value={period}
          today={today}
          noFuture={def.range.noFuture}
          onChange={setPeriod}
          onAll={def.range.start === 'all' ? () => setPeriod(null) : undefined}
        />
      )}
      {picks.map(p => (
        <Pick
          key={p.key}
          pick={p}
          page={title}
          value={chosen[p.key] ?? null}
          count={id => counts.data?.[id === null ? tab : `${tab}.${id}`]}
          onChange={id => setChosen(now => ({ ...now, [p.key]: id }))}
        />
      ))}
      {searchWords && (
        <SearchBox value={find} onChange={setFind} placeholder={searchWords} />
      )}
      {below.length === 1 && <ActionButton action={below[0]} />}
      {below.length > 1 && (
        <View style={styles.decide}>
          {below.map(a => (
            <View key={a.label} style={styles.half}>
              <ActionButton action={a} />
            </View>
          ))}
        </View>
      )}
      {loading ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : failed.isError && !view ? (
        <ErrorCard error={failed.error} onRetry={reload} />
      ) : view ? (
        <Decide.Provider value={setDeciding}>
          <Body
            view={view}
            words={
              def.serverSearch || !searchWords ? '' : find.trim().toLowerCase()
            }
            only={filtered}
          />
        </Decide.Provider>
      ) : null}
      {deciding && (
        <DecideWindow spec={deciding} onClose={() => setDeciding(null)} />
      )}
      {query.isFetchingNextPage && <Skeleton />}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  top: { height: 44 },
  rowBox: { gap: 6 },
  decide: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  details: {
    gap: 8,
    marginHorizontal: 6,
    backgroundColor: tones.blue[1],
    padding: 14,
  },
  detail: { flexDirection: 'row', gap: 10 },
  picture: { alignItems: 'center', paddingBottom: 4 },
  label: { width: 110 },
  value: { flex: 1 },
});
