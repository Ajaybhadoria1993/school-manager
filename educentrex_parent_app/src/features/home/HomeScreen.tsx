/** The day at a glance: was my child in school, what is owed, what is coming, and the way to everything else. */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/core/session/sessionStore';
import { may } from '@/core/session/types';
import { colors } from '@/core/theme/theme';
import {
  longDay,
  shortDay,
  todayInIndia,
  weekdayDay,
} from '@/core/utils/dates';
import { rupees } from '@/core/utils/money';
import { useRootNavigation, useTab } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import {
  Card,
  IconTile,
  ListRow,
  Pill,
  SectionTitle,
  Stats,
  Tiles,
  type Shortcut,
  type StatItem,
} from '@/shared/ui/kit';
import { HomeScreen as HomeFrame } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { STATUS } from '../attendance/model';
import {
  useAttendance,
  useBus,
  useExams,
  useFees,
  useNotifications,
  useSpecialDays,
  useTests,
} from '../child/api';
import { useChatUnread } from '../chat/api';
import { ChildChips, useChild, useRefreshAll } from '../child/ChildPage';
import type { ChildSummary } from '../child/types';
import { busState } from '../bus/model';
import { NotificationsOff } from '../notifications/NotificationsOff';
import { SwitchSchoolSheet, useMySchools } from '../school/SwitchSchool';

/** The tests and exam papers from today on, the soonest first. */
function ComingUp({ child }: { child: ChildSummary }) {
  const user = useSession(s => s.user);
  const tabs = useTab();
  const navigation = useRootNavigation();
  const exams = useExams(child.id, may(user, 'child.exams'));
  const tests = useTests(child.id, may(user, 'child.diary'));
  const special = useSpecialDays(child.id, may(user, 'child.timetable'));
  const today = todayInIndia();

  const items = [
    ...(exams.data?.items ?? []).flatMap(e =>
      e.papers
        .filter(p => p.date >= today)
        .map(p => ({
          key: p.id,
          date: p.date,
          title: `${p.subject.name} exam`,
          sub: e.name,
          open: () => tabs.open('exams'),
        })),
    ),
    ...(tests.data?.upcoming ?? []).map(t => ({
      key: t.id,
      date: t.date,
      title: `${t.subjectName} test`,
      sub: t.topic,
      open: () => tabs.open('exams'),
    })),
    ...(special.data?.items ?? []).map(s => ({
      key: s.id,
      date: s.date,
      title: s.title,
      sub: s.note ?? 'Special day',
      open: () => navigation.navigate('Calendar'),
    })),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);

  if (items.length === 0) {
    return null;
  }
  return (
    <>
      <SectionTitle title="Coming up" />
      {items.map(item => (
        <ListRow
          key={item.key}
          lead={<IconTile icon="cal" tone="pink" />}
          title={item.title}
          sub={`${weekdayDay(item.date)} · ${item.sub}`}
          onPress={item.open}
        />
      ))}
    </>
  );
}

function Today({ child }: { child: ChildSummary }) {
  const user = useSession(s => s.user);
  const tabs = useTab();
  const navigation = useRootNavigation();
  const today = todayInIndia();
  const attendance = useAttendance(
    child.id,
    today.slice(0, 7),
    may(user, 'child.attendance'),
  );
  const fees = useFees(child.id, undefined, may(user, 'child.fees'));
  const bus = useBus(child.id, may(user, 'child.transport'));

  const mark = attendance.data?.days.find(d => d.date === today);
  const stats: StatItem[] = [];
  if (attendance.data) {
    stats.push({
      label: 'Today',
      value: mark ? STATUS[mark.status].label : 'Not marked',
      tone: mark ? STATUS[mark.status].tone : 'grey',
      icon: 'usercheck',
    });
    const percent = attendance.data.year.percent;
    stats.push({
      label: 'Attendance this year',
      value: percent === null ? '—' : `${percent}%`,
      tone: 'brand',
      icon: 'chart',
    });
  }

  const shortcuts: (Shortcut | false)[] = [
    may(user, 'child.attendance') && {
      label: 'Attendance',
      icon: 'usercheck',
      tone: 'green',
      onPress: () => tabs.open('attendance'),
    },
    may(user, 'child.diary') && {
      label: 'CW & HW',
      icon: 'book',
      tone: 'brand',
      onPress: () => tabs.open('diary'),
    },
    may(user, 'child.timetable') && {
      label: 'Time table',
      icon: 'clock',
      tone: 'pink',
      onPress: () => navigation.navigate('Timetable'),
    },
    may(user, 'child.exams') && {
      label: 'Exams & marks',
      icon: 'award',
      tone: 'amber',
      onPress: () => tabs.open('exams'),
    },
    (may(user, 'child.exams') || may(user, 'child.diary')) && {
      label: 'Perfor­mance',
      icon: 'activity',
      tone: 'sky',
      onPress: () => navigation.navigate('Performance'),
    },
    // Only a child who rides the school bus has it.
    !!bus.data?.assigned && {
      label: 'School bus',
      icon: 'bus',
      tone: 'amber',
      onPress: () => navigation.navigate('Bus'),
    },
    may(user, 'child.fees') && {
      label: 'Fees',
      icon: 'rupee',
      tone: 'green',
      onPress: () => navigation.navigate('Fees'),
    },
    // Who took the child home from school (2026-12-27): every parent sees it.
    {
      label: 'Pickup',
      icon: 'usercheck',
      tone: 'green',
      onPress: () => navigation.navigate('Pickup'),
    },
    may(user, 'child.leave') && {
      label: 'Leave',
      icon: 'file',
      tone: 'red',
      onPress: () => navigation.navigate('Leave'),
    },
    may(user, 'calendar.view') && {
      label: 'Holidays',
      icon: 'cal',
      tone: 'sky',
      onPress: () => navigation.navigate('Calendar'),
    },
  ];

  const state = bus.data?.assigned ? busState(bus.data) : null;
  const due = fees.data?.totals.dueNow ?? 0;

  return (
    <>
      {stats.length > 0 && <Stats items={stats} />}
      {due > 0 && (
        <ListRow
          hot
          lead={<IconTile icon="rupee" tone="amber" />}
          title={`Fees to pay: ${rupees(due)}`}
          sub={`As on ${longDay(today)}`}
          onPress={() => navigation.navigate('Fees')}
        />
      )}
      {state && (
        <ListRow
          lead={<IconTile icon="bus" tone="brand" />}
          title={bus.data?.route?.name ?? 'School bus'}
          sub={
            bus.data?.stop?.name
              ? `Boards at ${bus.data.stop.name}`
              : state.detail
          }
          right={<Pill text={state.label} tone={state.tone} />}
          onPress={() => navigation.navigate('Bus')}
        />
      )}
      <Tiles items={shortcuts.filter((s): s is Shortcut => !!s)} stacked />
      <ComingUp child={child} />
      {attendance.data?.monthTally.days ? (
        <AppText size={12} color={colors.muted} style={styles.foot}>
          {`${attendance.data.monthTally.present} present, ${
            attendance.data.monthTally.half_day
              ? `${attendance.data.monthTally.half_day} half day, `
              : ''
          }${attendance.data.monthTally.absent} absent up to ${shortDay(
            today,
          )} this month`}
        </AppText>
      ) : null}
    </>
  );
}

export function HomeScreen() {
  const user = useSession(s => s.user);
  const tenant = useSession(s => s.tenant);
  const navigation = useRootNavigation();
  const { query, items, child } = useChild();
  const unread = useNotifications().data?.unread ?? 0;
  const messages = useChatUnread();
  const refresh = useRefreshAll();
  const { canSwitch } = useMySchools();
  const [switching, setSwitching] = useState(false);

  return (
    <HomeFrame
      name={query.data?.parent.name || user?.name || ''}
      sub={query.data?.parent.school || tenant?.name || ''}
      unread={unread}
      chat={
        messages === null
          ? undefined
          : {
              unread: messages,
              onPress: () => navigation.navigate('Chat'),
            }
      }
      onProfile={() => navigation.navigate('Profile')}
      onNotifications={() => navigation.navigate('Notifications')}
      onSchool={canSwitch ? () => setSwitching(true) : undefined}
      {...refresh}
    >
      {switching ? (
        <SwitchSchoolSheet onClose={() => setSwitching(false)} />
      ) : null}
      {query.isPending ? (
        <>
          <Skeleton height={90} />
          <Skeleton />
          <Skeleton />
        </>
      ) : query.isError ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : child ? (
        <>
          <NotificationsOff />
          <ChildChips items={items} active={child.id} />
          <Card>
            <View style={styles.child}>
              <IconTile icon="user" size={46} />
              <View style={styles.words}>
                <AppText size={17} weight={800}>
                  {child.name}
                </AppText>
                <AppText size={13} color={colors.muted}>
                  {[
                    child.place?.label,
                    child.place?.rollNumber
                      ? `Roll ${child.place.rollNumber}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </AppText>
              </View>
            </View>
          </Card>
          <Today key={child.id} child={child} />
        </>
      ) : (
        <EmptyCard icon="users" text="No child is studying here now." />
      )}
    </HomeFrame>
  );
}

const styles = StyleSheet.create({
  child: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  words: { flex: 1, gap: 2 },
  foot: { textAlign: 'center' },
});
