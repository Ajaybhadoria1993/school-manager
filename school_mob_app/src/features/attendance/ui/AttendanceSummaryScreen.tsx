/**
 * A person's attendance for the whole session (2026-12-23), as the website's window shows it: the school's working days, how many have gone, and
 * how many of them the person was present, absent or on leave, with a percent. Yearly adds up the session; Monthly shows one month, picked from the
 * months that have begun. A student, a teacher and a staff member are one screen: only the server's words differ (see `yearOf`).
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { queryKeys } from '@/core/query/keys';
import { longDay } from '@/core/utils/dates';
import { AppText } from '@/shared/ui/AppText';
import { Card, ListRow, Note, Pill, Progress, SectionTitle, Stats } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { attendanceApi } from '../api';
import {
  monthShort,
  monthWords,
  percentWords,
  type YearKind,
  type YearMonth,
  type YearSummary,
} from '../model';

type View_ = 'year' | 'month';

/** The figures of one stretch: the whole session, or one month. */
interface Stretch {
  total: number;
  gone: number;
  present: number;
  absent: number;
  leave: number;
  percent: number | null;
}

const toneOf = (percent: number | null) =>
  percent == null ? 'grey' : percent >= 90 ? 'green' : percent >= 75 ? 'amber' : 'red';

function Figures({ stretch, label }: { stretch: Stretch; label: string }) {
  return (
    <>
      <Stats
        items={[
          { label: `Working days ${label}`, value: stretch.total, tone: 'blue', icon: 'cal' },
          { label: 'Gone so far', value: stretch.gone, tone: 'sky', icon: 'clock' },
          { label: 'Present', value: stretch.present, tone: 'green', icon: 'usercheck' },
          { label: 'Absent', value: stretch.absent, tone: 'red', icon: 'userx' },
          ...(stretch.leave > 0
            ? [{ label: 'Leave', value: stretch.leave, tone: 'amber' as const, icon: 'file' as const }]
            : []),
        ]}
      />
      <Card>
        <Progress
          label="Attendance"
          value={percentWords(stretch.percent)}
          percent={stretch.percent ?? 0}
        />
      </Card>
    </>
  );
}

/**
 * The paid days of leave: the days the leave days took and the days the half days took, the leave not paid, and what is left. Monthly also says what
 * the month could still pay (with 1 a month, one half day leaves half a day), next to what the session has (the website says the same).
 */
function PaidLeaveFigures({ data, month }: { data: YearSummary; month?: YearMonth }) {
  const paid = data.paidLeave;
  if (!paid) return null;
  const taken = month ? month.paidLeave ?? 0 : paid.used;
  const byHalfDays = month ? month.paidFromHalfDays ?? 0 : paid.usedFromHalfDays ?? 0;
  const unpaid = month ? month.unpaidLeave ?? 0 : paid.unpaid;
  return (
    <>
      <SectionTitle title="Paid leave" />
      <Stats
        items={[
          { label: 'Allowed in the session', value: paid.allowed, tone: 'blue', icon: 'cal' },
          { label: 'Paid by leave days', value: taken - byHalfDays, tone: 'green', icon: 'check' },
          { label: 'Paid by half days', value: byHalfDays, tone: 'green', icon: 'check' },
          { label: month ? 'Not paid this month' : 'Leave not paid', value: unpaid, tone: unpaid > 0 ? 'red' : 'grey', icon: 'file' },
          ...(month ? [{ label: 'Paid leave left this month', value: month.paidLeftInMonth ?? 0, tone: 'sky' as const, icon: 'clock' as const }] : []),
          { label: month ? 'Paid leave left in the session' : 'Paid leave left', value: paid.left, tone: 'sky', icon: 'clock' },
        ]}
      />
      {ruleNotes(paid).map(text => (
        <Note key={text} text={text} tone="grey" icon="bell" />
      ))}
    </>
  );
}

const daysWord = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** What the school's paid leave rule says that the figures do not: the limit a month, and the half days. */
function ruleNotes(paid: NonNullable<YearSummary['paidLeave']>): string[] {
  const halfDays = paid.halfDays ?? 0;
  const cut = paid.halfDayCut ?? 0;
  const notes: string[] = [];
  if (paid.perMonth != null) notes.push(`Paid leave is at most ${daysWord(paid.perMonth)} a month.`);
  if (halfDays > 0 && paid.halfDayUsesLeave) notes.push(`${halfDays} half ${halfDays === 1 ? 'day takes' : 'days take'} half a day of paid leave each.`);
  if (halfDays > 0 && cut > 0) notes.push(`A half day not covered by paid leave costs ${cut === 1 ? 'a whole' : 'half a'} day's pay.`);
  return notes;
}

function notesOf(data: YearSummary, month?: YearMonth): string[] {
  const notes: string[] = [];
  const notTaken = month ? month.notTaken ?? 0 : data.notTaken;
  const notCounted = month ? month.notCounted ?? 0 : data.notCounted;
  if (notTaken > 0) notes.push(`${notTaken} day${notTaken === 1 ? '' : 's'} not taken yet`);
  if (notCounted > 0) notes.push(`${notCounted} day${notCounted === 1 ? '' : 's'} not counted`);
  if (!month && data.joined) notes.push(`Joined on ${longDay(data.joined)}`);
  return notes;
}

export function AttendanceSummaryScreen({
  kind,
  id,
  name,
  onBack,
}: {
  kind: YearKind;
  id: string;
  name: string;
  onBack: () => void;
}) {
  const summary = useQuery({
    queryKey: queryKeys.yearSummary(kind, id),
    queryFn: () => attendanceApi.year(kind, id),
  });
  const [view, setView] = useState<View_>('year');
  const [picked, setPicked] = useState<string | null>(null);
  const data = summary.data;
  const months = data?.months ?? [];
  const month = months.find(m => m.month === picked) ?? months[months.length - 1];

  return (
    <PageScreen
      title="Attendance"
      sub={data ? `${name} · ${data.year}` : name}
      onBack={onBack}
      refreshing={summary.isRefetching}
      onRefresh={() => void summary.refetch()}
    >
      {summary.isPending ? (
        <>
          <Skeleton height={48} />
          <Skeleton height={140} />
        </>
      ) : !data ? (
        <ErrorCard error={summary.error} onRetry={() => void summary.refetch()} />
      ) : (
        <>
          <TopOn value={view} />
          <View style={styles.tabs} accessibilityRole="tablist">
            {(['year', 'month'] as const).map(key => (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityState={{ selected: view === key }}
                onPress={() => setView(key)}
                style={[styles.tab, view === key && styles.tabOn]}
              >
                <AppText
                  size={14}
                  weight={700}
                  color={view === key ? colors.white : colors.muted}
                >
                  {key === 'year' ? 'Yearly' : 'Monthly'}
                </AppText>
              </Pressable>
            ))}
          </View>

          {view === 'year' ? (
            <>
              <Figures
                label="this session"
                stretch={{
                  total: data.workingDays.total,
                  gone: data.workingDays.sofar,
                  present: data.present,
                  absent: data.absent,
                  leave: data.leave,
                  percent: data.percent,
                }}
              />
              {notesOf(data).map(text => (
                <Note key={text} text={text} tone="grey" icon="bell" />
              ))}
              <PaidLeaveFigures data={data} />
              {months.length > 0 && <SectionTitle title="Month by month" />}
              {months.map(m => (
                <ListRow
                  key={m.month}
                  title={monthWords(m.month)}
                  sub={`${m.present} present · ${m.absent} absent${
                    m.leave > 0 ? ` · ${m.leave} leave` : ''
                  } of ${m.gone} days`}
                  right={<Pill text={percentWords(m.percent)} tone={toneOf(m.percent)} />}
                  onPress={() => {
                    setPicked(m.month);
                    setView('month');
                  }}
                />
              ))}
            </>
          ) : !month ? (
            <Note text="No month has begun yet" tone="grey" />
          ) : (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.months}
              >
                {months.map(m => (
                  <Pressable
                    key={m.month}
                    accessibilityRole="button"
                    accessibilityLabel={monthWords(m.month)}
                    accessibilityState={{ selected: m.month === month.month }}
                    onPress={() => setPicked(m.month)}
                    style={[styles.chip, m.month === month.month && styles.tabOn]}
                  >
                    <AppText
                      size={13}
                      weight={700}
                      color={m.month === month.month ? colors.white : colors.muted}
                    >
                      {monthShort(m.month)}
                    </AppText>
                  </Pressable>
                ))}
              </ScrollView>
              <AppText size={15} weight={700}>
                {monthWords(month.month)}
              </AppText>
              <Figures label="this month" stretch={month} />
              <PaidLeaveFigures data={data} month={month} />
              {notesOf(data, month).map(text => (
                <Note key={text} text={text} tone="grey" icon="bell" />
              ))}
            </>
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.border,
    borderRadius: 999,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: { backgroundColor: colors.navy },
  months: { gap: 8, paddingVertical: 2 },
  chip: {
    minWidth: 56,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.border,
  },
});
