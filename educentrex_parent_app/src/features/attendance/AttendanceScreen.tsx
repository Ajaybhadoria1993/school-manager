/** A month of the child's attendance as a calendar, with the month's and the year's count. */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, tones } from '@/core/theme/theme';
import { todayInIndia, weekdayDay } from '@/core/utils/dates';
import { MONTH_NAMES, monthCells, shiftMonth } from '@/core/utils/dateRange';
import { AppText } from '@/shared/ui/AppText';
import { Card, IconTile, ListRow, Pill, Stats } from '@/shared/ui/kit';
import { MonthStepper } from '@/shared/ui/MonthStepper';
import { useAttendance } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { ChildSummary } from '../child/types';
import { STATUS } from './model';

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function Month({ child }: { child: ChildSummary }) {
  const today = todayInIndia();
  const [month, setMonth] = useState(today.slice(0, 7));
  const query = useAttendance(child.id, month);

  return (
    <>
      <MonthStepper
        month={month}
        onChange={setMonth}
        max={today.slice(0, 7)}
        min={shiftMonth(today.slice(0, 7), -23)}
      />
      <Loaded query={query}>
        {data => {
          const marks = new Map(data.days.map(d => [d.date, d]));
          const missed = data.days.filter(d => d.status !== 'present');
          const percent = data.year.percent;
          return (
            <>
              <Stats
                items={[
                  {
                    label: 'Present',
                    value: data.monthTally.present,
                    tone: 'green',
                  },
                  {
                    label: 'Absent',
                    value: data.monthTally.absent,
                    tone: 'red',
                  },
                  {
                    label: 'Late',
                    value: data.monthTally.late,
                    tone: 'amber',
                  },
                  ...(data.monthTally.half_day
                    ? [
                        {
                          label: 'Half day',
                          value: data.monthTally.half_day,
                          tone: 'blue' as const,
                        },
                      ]
                    : []),
                  {
                    label: 'Leave',
                    value: data.monthTally.leave,
                    tone: 'violet',
                  },
                  {
                    label: 'This year',
                    value: percent === null ? '—' : `${percent}%`,
                    tone: 'blue',
                    icon: 'chart',
                  },
                ]}
              />
              <Card>
                <View style={styles.week}>
                  {WEEK.map((w, i) => (
                    <AppText
                      key={i}
                      size={11}
                      weight={700}
                      color={colors.chevron}
                      style={styles.cell}
                    >
                      {w}
                    </AppText>
                  ))}
                </View>
                <View style={styles.grid}>
                  {monthCells(month).map((day, i) => {
                    const mark = day ? marks.get(day) : undefined;
                    const [ink, soft] = mark
                      ? tones[STATUS[mark.status].tone]
                      : [colors.muted, 'transparent'];
                    return (
                      <View key={day ?? `blank-${i}`} style={styles.cell}>
                        {day ? (
                          <Pressable
                            accessibilityLabel={`${weekdayDay(day)}${
                              mark ? `, ${STATUS[mark.status].label}` : ''
                            }`}
                            style={[
                              styles.day,
                              { backgroundColor: soft },
                              day === today && styles.today,
                            ]}
                          >
                            <AppText size={13} weight={700} color={ink}>
                              {Number(day.slice(8))}
                            </AppText>
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              </Card>
              {missed.map(d => (
                <ListRow
                  key={d.date}
                  lead={<IconTile icon="cal" tone={STATUS[d.status].tone} />}
                  title={weekdayDay(d.date)}
                  sub={[
                    d.periods
                      ? `${d.periods} ${d.periods === 1 ? 'period' : 'periods'}`
                      : '',
                    d.reason,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  right={
                    <Pill
                      text={STATUS[d.status].label}
                      tone={STATUS[d.status].tone}
                    />
                  }
                />
              ))}
              {data.days.length === 0 && (
                <AppText color={colors.muted} style={styles.none}>
                  {`No attendance marked in ${
                    MONTH_NAMES[Number(month.slice(5)) - 1]
                  }.`}
                </AppText>
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}

export function AttendanceScreen() {
  return (
    <ChildPage title="Attendance" tab>
      {child => <Month child={child} />}
    </ChildPage>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', marginBottom: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    width: `${100 / 7}%`,
    alignItems: 'center',
    textAlign: 'center',
    paddingVertical: 2,
  },
  day: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  today: { borderWidth: 1.5, borderColor: colors.navy },
  none: { textAlign: 'center' },
});
