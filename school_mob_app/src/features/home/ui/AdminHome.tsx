/**
 * The school's home on the phone, the same as the website's dashboard (2026-12-07, owner: few numbers, each about the days chosen): Today, the
 * last 7 days or this month; students and teachers present; the fees, the money spent and the balance (accounts.reports); what needs attention;
 * admission (inquiries and new students); the classes with most absences; what is coming up; where the money went.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { colors, tones } from '@/core/theme/theme';
import { shortDay, todayInIndia } from '@/core/utils/dates';
import { canOnSchool } from '@/core/utils/permissions';
import { rupees } from '@/features/pages/format';
import { openPage, useRootNavigation } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { Segments } from '@/shared/ui/filters';
import {
  Card,
  IconTile,
  ListRow,
  Note,
  SectionTitle,
  Stats,
  Tiles,
  type Shortcut,
} from '@/shared/ui/kit';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { homeApi } from '../api';
import {
  ATTENTION,
  changeWords,
  rangeDays,
  type DashRange,
  type SchoolDashboard,
  type SchoolOffice,
} from '../model';
import { EventRow } from './ComingUp';
import { HomeShell } from './HomeShell';

const RANGES: { key: DashRange; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: '7 days' },
  { key: 'month', label: 'This month' },
];

/** A figure with how it moved against the days before ("+4 pts"). */
function Figure({
  label,
  value,
  change,
  tone,
}: {
  label: string;
  value: string;
  change?: string | null;
  tone?: string;
}) {
  return (
    <Card style={styles.figure}>
      <AppText size={11.5} color={colors.muted}>
        {label}
      </AppText>
      <AppText size={18} weight={700} color={tone}>
        {value}
      </AppText>
      {change ? (
        <AppText
          size={11}
          weight={600}
          color={change.startsWith('-') ? colors.danger : tones.green[0]}
        >
          {change}
        </AppText>
      ) : null}
    </Card>
  );
}

function Figures({
  d,
  office,
  range,
}: {
  d: SchoolDashboard;
  office: SchoolOffice | undefined;
  range: DashRange;
}) {
  const p = d.period;
  const teachersAll = p
    ? p.teachers.present + p.teachers.late + p.teachers.absent
    : 0;
  const money = office?.money;
  return (
    <>
      <View style={styles.figures}>
        <Figure
          label="Students present"
          value={
            p?.attendance.percent == null
              ? 'Not taken'
              : `${p.attendance.percent}%`
          }
          change={
            p
              ? changeWords(
                  p.attendance.percent,
                  p.attendance.before.percent,
                  true,
                )
              : null
          }
        />
        <Figure
          label="Teachers present"
          value={
            !p || teachersAll === 0
              ? '–'
              : range === 'today'
              ? `${p.teachers.present + p.teachers.late} / ${teachersAll}`
              : `${p.teachers.percent ?? 0}%`
          }
          change={
            p
              ? changeWords(p.teachers.percent, p.teachers.before.percent, true)
              : null
          }
        />
      </View>
      {money && (
        <View style={styles.figures}>
          <Figure
            label="Fees collected"
            value={rupees(money.totals.fees)}
            change={changeWords(money.totals.fees, money.before.fees)}
          />
          <Figure label="Money spent" value={rupees(money.totals.out)} />
          <Figure
            label="Balance"
            value={rupees(money.totals.net)}
            tone={money.totals.net < 0 ? colors.danger : undefined}
          />
        </View>
      )}
    </>
  );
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
  const open = (title: string) => () => openPage(navigation, title);
  const today = todayInIndia();
  const [range, setRange] = useState<DashRange>('today');
  const { from, to } = rangeDays(range, today);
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
            onPress: onAttendance,
          } as const,
        ]
      : []),
    ...(canOnSchool(user, 'staffleaves.view', 'timetable.edit')
      ? [
          {
            label: 'Leave',
            icon: 'swap',
            tone: 'amber',
            onPress: open('Leave & arrangements'),
          } as const,
        ]
      : []),
    ...(canOnSchool(user, 'fees.collect', 'fees.manage')
      ? [
          {
            label: 'Collect fee',
            icon: 'rupee',
            tone: 'green',
            onPress: open('Student fees'),
          } as const,
        ]
      : []),
    ...(canOnSchool(user, 'events.view', 'events.collect', 'events.manage')
      ? [
          {
            label: 'Events',
            icon: 'cal',
            tone: 'violet',
            onPress: open('Events & functions'),
          } as const,
        ]
      : []),
  ];

  const d = query.data;
  const p = d?.period;
  const money = office.data?.money;
  const inquiries = office.data?.inquiries;

  return (
    <HomeShell onProfile={onProfile}>
      <Segments items={RANGES} value={range} onChange={setRange} />
      {query.isPending ? (
        <>
          <Skeleton height={88} />
          <Skeleton height={78} />
        </>
      ) : query.isError ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : d ? (
        <>
          {range === 'today' &&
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
          {range === 'today' &&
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
          <Figures d={d} office={office.data} range={range} />
        </>
      ) : null}
      {tiles.length > 0 && <Tiles items={tiles} />}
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
                onPress={open(look.page)}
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
              text={`Nothing spent ${
                range === 'today' ? 'today' : `from ${shortDay(from)}`
              }.`}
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
  figures: { flexDirection: 'row', gap: 10 },
  figure: { flex: 1, gap: 3, paddingVertical: 12 },
  spent: { gap: 8 },
  spentLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  total: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  flex: { flex: 1 },
});
