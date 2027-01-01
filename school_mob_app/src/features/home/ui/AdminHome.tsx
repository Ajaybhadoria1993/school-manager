/**
 * The school's home on the phone, the same as the website's dashboard (2026-12-07, owner: few numbers, each about the days chosen; since
 * 2026-12-12 any day, week, month, year or days of the calendar): students and teachers present; the fees, the money spent and the balance (accounts.reports); what needs attention;
 * admission (inquiries and new students); the classes with most absences; what is coming up; where the money went.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import {
  inPeriod,
  periodOf,
  upTo,
  versusWords,
  workingDayTag,
  type Period,
} from '@/core/utils/dateRange';
import { todayInIndia } from '@/core/utils/dates';
import { canOnSchool } from '@/core/utils/permissions';
import { useLeavesWaiting } from '@/features/leave/school';
import { MyLeaveCards } from '@/features/leave/ui/MyLeaveHome';
import { leavePageOf } from '@/features/more/menu';
import { rupees } from '@/features/pages/format';
import { openPage, useRootNavigation } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { DateFilter } from '@/shared/ui/DateFilter';
import {
  Card,
  IconTile,
  ListRow,
  Note,
  SectionTitle,
  Stats,
  Tiles,
  type Shortcut,
  type StatItem,
} from '@/shared/ui/kit';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { homeApi } from '../api';
import {
  ATTENTION,
  changeWords,
  type SchoolDashboard,
  type SchoolOffice,
} from '../model';
import { EventRow } from './ComingUp';
import { HomeShell } from './HomeShell';

/** How a figure moved against the days before, as a card says it; `upIsBad` for money going out. */
function moved(
  words: string | null,
  versus: string,
  upIsBad = false,
): StatItem['change'] {
  if (!words) {
    return null;
  }
  const up = !words.startsWith('-');
  return { up, by: words.replace(/^[+-]/, ''), good: up !== upIsBad, versus };
}

/** Money against the days before; "New" when there was none then, as the website says it. */
function movedMoney(
  now: number,
  before: number,
  versus: string,
  upIsBad = false,
): StatItem['change'] {
  return before === 0 && now !== 0
    ? { by: 'New', versus }
    : moved(changeWords(now, before), versus, upIsBad);
}

/** The day's figures: who came, then the money, the balance across the line. */
function figures(
  d: SchoolDashboard,
  office: SchoolOffice | undefined,
  /** One day says how many came of how many; more days say a percentage. */
  oneDay: boolean,
  versus: string,
): StatItem[] {
  const p = d.period;
  const teachersIn = p
    ? p.teachers.present + p.teachers.late + (p.teachers.half_day ?? 0)
    : 0;
  const teachersAll = p ? teachersIn + p.teachers.absent : 0;
  const money = office?.money;
  const attendance = moved(
    p
      ? changeWords(
          p.attendance.percent,
          p.attendance.before.percent,
          true,
        )
      : null,
    versus,
  );
  return [
    {
      label: 'Students present',
      value:
        p?.attendance.percent == null
          ? 'Not taken'
          : `${p.attendance.percent}%`,
      icon: 'usercheck',
      tone: 'blue',
      change: attendance,
      note:
        !attendance && p?.attendance.percent != null
          ? `${p.attendance.absent} absent`
          : undefined,
    },
    {
      label: 'Teachers present',
      value:
        !p || teachersAll === 0
          ? '–'
          : oneDay
          ? `${teachersIn} / ${teachersAll}`
          : `${p.teachers.percent ?? 0}%`,
      icon: 'users',
      tone: 'violet',
      change: moved(
        p
          ? changeWords(p.teachers.percent, p.teachers.before.percent, true)
          : null,
        versus,
      ),
    },
    ...(money
      ? [
          {
            label: 'Fees collected',
            value: rupees(money.totals.fees),
            icon: 'wallet' as const,
            tone: 'blue' as const,
            change: movedMoney(money.totals.fees, money.before.fees, versus),
          },
          {
            label: 'Money spent',
            value: rupees(money.totals.out),
            icon: 'banknote' as const,
            tone: 'amber' as const,
            change: movedMoney(
              money.totals.out,
              money.before.out,
              versus,
              true,
            ),
          },
          {
            label: 'Balance',
            value: rupees(money.totals.net),
            icon: 'scale' as const,
            tone: money.totals.net < 0 ? ('red' as const) : ('green' as const),
            pill:
              money.totals.net < 0
                ? { text: 'Overspent', good: false }
                : { text: 'In Balance', good: true },
          },
        ]
      : []),
  ];
}

export function AdminHome({
  onProfile,
  onAttendance,
}: {
  onProfile: () => void;
  onStudents?: () => void;
  onAttendance: () => void;
}) {
  const user = useUser();
  const navigation = useRootNavigation();
  const open = (title: string, tab?: string) => () =>
    openPage(navigation, title, tab ? { tab } : undefined);
  const leaves = useLeavesWaiting();
  const today = todayInIndia();
  const [period, setPeriod] = useState<Period>(() => periodOf('day', today));
  const { from, to } = upTo(period, today);
  const isToday = from === today && to === today;
  const seesOffice = canOnSchool(user, 'accounts.reports', 'inquiries.view');
  const query = useQuery({
    queryKey: [...queryKeys.dashboard(from), to],
    queryFn: () => homeApi.schoolDashboard(from, to),
  });
  const office = useQuery({
    queryKey: ['dashboard', 'office', from, to],
    queryFn: () => homeApi.schoolOffice(from, to),
    enabled: seesOffice,
  });

  const tiles: Shortcut[] = [
    ...(canOnSchool(user, 'attendance.view')
      ? [
          {
            label: 'Attendance',
            icon: 'usercheck',
            tone: 'blue',
            page: 'Student attendance',
            onPress: onAttendance,
          } as const,
        ]
      : []),
    ...(canOnSchool(user, 'staffleaves.view')
      ? [
          {
            label: 'Leave',
            icon: 'mail',
            tone: 'amber',
            page: 'Leave',
            count: leaves,
            onPress: open('Leave'),
          } as const,
        ]
      : canOnSchool(user, 'timetable.edit')
      ? [
          {
            label: 'Arrangements',
            icon: 'swap',
            tone: 'amber',
            page: 'Arrangements',
            onPress: open('Arrangements'),
          } as const,
        ]
      : []),
    ...(canOnSchool(user, 'fees.collect', 'fees.manage')
      ? [
          {
            label: 'Collect fee',
            icon: 'rupee',
            tone: 'green',
            page: 'Student fees',
            onPress: open('Student fees'),
          } as const,
        ]
      : []),
    ...(canOnSchool(user, 'transport.view') ? [{ label: 'Buses', icon: 'bus', tone: 'sky', page: 'Live tracking', onPress: open('Live tracking') } as const] : []),
    ...(canOnSchool(user, 'events.view', 'events.collect', 'events.manage')
      ? [
          {
            label: 'Events',
            icon: 'cal',
            tone: 'violet',
            page: 'Events & functions',
            onPress: open('Events & functions'),
          } as const,
        ]
      : []),
  ];

  // A line with room left (the accountant's) takes the other money pages, as many as fit in it (2026-12-12, owner).
  const moneyPages: Shortcut[] = [
    ...(canOnSchool(user, 'fees.collect', 'fees.manage')
      ? [
          {
            label: 'Fees',
            icon: 'rupee',
            tone: 'blue',
            page: 'Student fees',
            onPress: open('Student fees'),
          } as const,
        ]
      : []),
    ...(canOnSchool(user, 'expenses.view', 'expenses.manage')
      ? [
          {
            label: 'Expenses',
            icon: 'card',
            tone: 'red',
            page: 'Expenses',
            onPress: open('Expenses'),
          } as const,
        ]
      : []),
  ];
  const line = tiles.length < 4 ? [...tiles, ...moneyPages].slice(0, 4) : tiles;

  const d = query.data;
  const p = d?.period;
  const money = office.data?.money;
  const inquiries = office.data?.inquiries;

  return (
    <HomeShell onProfile={onProfile}>
      <DateFilter value={period} today={today} noFuture onChange={setPeriod} />
      {p && (
        <AppText size={12} weight={600} color={colors.onHeader}>
          {workingDayTag(p.workingDays, from === to)}
        </AppText>
      )}
      {query.isPending ? (
        <>
          <Skeleton height={88} />
          <Skeleton height={78} />
        </>
      ) : query.isError ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : d ? (
        <>
          {isToday &&
            (d.attendance.holiday || !d.attendance.working) && (
              <Note
                text={
                  d.attendance.holiday
                    ? `Holiday: ${d.attendance.holiday}`
                    : 'No school today.'
                }
                tone="violet"
                icon="cal"
              />
            )}
          {isToday &&
            d.upcoming
              .filter(
                u =>
                  u.kind === 'special' &&
                  u.startDate <= today &&
                  u.endDate >= today,
              )
              .map(u => (
                <Note
                  key={u.title}
                  text={[u.title, u.detail].filter(Boolean).join(' · ')}
                  tone="sky"
                  icon="cal"
                />
              ))}
          <Stats
            items={figures(
              d,
              office.data,
              from === to,
              versusWords(period, today),
            )}
          />
        </>
      ) : null}
      {line.length > 0 && (
        <Tiles items={line} />
      )}
      <MyLeaveCards />
      {d && (d.attention.length > 0 || d.students.total === 0) && (
        <>
          <SectionTitle title="Needs your attention" />
          {d.students.total === 0 && canOnSchool(user, 'students.add') && (
            <ListRow
              lead={<IconTile icon="userplus" tone="blue" />}
              title="Add your first student"
              onPress={() => navigation.navigate('AdmitStudent')}
            />
          )}
          {d.attention.map(item => {
            const look = ATTENTION[item.kind];
            return look ? (
              <ListRow
                key={item.kind}
                lead={<IconTile icon={look.icon} tone={look.tone} />}
                title={look.words(item.count, item.amount)}
                onPress={open(
                  item.kind === 'leave_pending' ? leavePageOf(user) : look.page,
                  look.tab,
                )}
              />
            ) : null;
          })}
        </>
      )}
      {p && (
        <>
          <SectionTitle title="Admission" />
          <Stats
            items={[
              ...(inquiries
                ? [
                    {
                      value: inquiries.asked,
                      label: 'Inquiries',
                      tone: 'amber' as const,
                    },
                    {
                      value: inquiries.admitted,
                      label: 'From inquiry',
                      tone: 'violet' as const,
                    },
                  ]
                : []),
              {
                value: p.students.admitted,
                label: 'New students',
                tone: 'green',
              },
            ]}
          />
        </>
      )}
      {p && p.absentClasses.length > 0 && (
        <>
          <SectionTitle title="Most absences" />
          {p.absentClasses.slice(0, 5).map(c => (
            <ListRow
              key={c.classId}
              lead={<IconTile icon="userx" tone="red" />}
              title={c.name}
              right={
                <AppText size={13} weight={700} color={colors.danger}>
                  {`${c.absent} absent`}
                </AppText>
              }
            />
          ))}
        </>
      )}
      {d && d.upcoming.length > 0 && (
        <>
          <SectionTitle
            title="Coming up"
            link="Calendar"
            onPress={() => navigation.navigate('Calendar')}
          />
          {d.upcoming.slice(0, 3).map(item => (
            <EventRow key={item.title + item.startDate} item={item} />
          ))}
        </>
      )}
      {money && (
        <>
          <SectionTitle
            title="Where the money went"
            link={
              canOnSchool(user, 'accounts.reports') ? 'Day book' : undefined
            }
            onPress={open('Day book')}
          />
          {money.spentOn.length === 0 ? (
            <Note
              text={`Nothing spent ${inPeriod(period, today)}.`}
              tone="green"
              icon="rupee"
            />
          ) : (
            <Card style={styles.spent}>
              {money.spentOn.map(l => (
                <View key={l.head} style={styles.spentLine}>
                  <AppText
                    size={13}
                    color={colors.muted}
                    numberOfLines={1}
                    style={styles.flex}
                  >
                    {l.head}
                  </AppText>
                  <AppText size={13} weight={700}>
                    {rupees(l.amount)}
                  </AppText>
                </View>
              ))}
              <View style={[styles.spentLine, styles.total]}>
                <AppText size={13} weight={700} style={styles.flex}>
                  Total out
                </AppText>
                <AppText size={13} weight={700}>
                  {rupees(money.totals.out)}
                </AppText>
              </View>
            </Card>
          )}
        </>
      )}
    </HomeShell>
  );
}

const styles = StyleSheet.create({
  spent: { gap: 8 },
  spentLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  total: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  flex: { flex: 1 },
});
