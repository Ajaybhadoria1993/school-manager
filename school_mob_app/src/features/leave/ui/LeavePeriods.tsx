/** The periods a teacher has on the days of the leave being answered, day by day: read when the Approve or Decline window opens. */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ApiEndpoints } from '@/core/network/endpoints';
import { queryKeys } from '@/core/query/keys';
import { colors } from '@/core/theme/theme';
import { clock12, weekdayDay } from '@/core/utils/dates';
import { read } from '@/features/pages/http';
import { AppText } from '@/shared/ui/AppText';

interface Day {
  date: string;
  holiday: string | null;
  periods: {
    period: number;
    start: string;
    end: string;
    label: string;
    subjectName: string;
    /** The medium it is on, for a teacher of more than one. */
    side: string | null;
  }[];
}

export interface LeavePeriodList {
  days: Day[];
  moreDays: number;
}

const countOf = (day: Day) => {
  if (day.holiday) {
    return `Holiday: ${day.holiday}`;
  }
  const n = day.periods.length;
  return n === 0 ? 'No periods' : n === 1 ? '1 period' : `${n} periods`;
};

export function LeavePeriods({ leaveId }: { leaveId: string }) {
  const { data, isError, refetch } = useQuery({
    queryKey: queryKeys.leavePeriods(leaveId),
    queryFn: () =>
      read<LeavePeriodList>(ApiEndpoints.leavePeriods(leaveId)),
    staleTime: 0,
  });

  if (!data) {
    return isError ? (
      <Pressable onPress={() => void refetch()} accessibilityRole="button">
        <AppText size={13} weight={600} color={colors.danger}>
          Could not load the periods. Try again
        </AppText>
      </Pressable>
    ) : (
      <AppText size={13} color={colors.muted}>
        Loading periods...
      </AppText>
    );
  }
  if (data.days.length === 0) {
    return null;
  }
  return (
    <View style={styles.all}>
      <AppText size={13.5} weight={700}>
        {data.days.length + data.moreDays === 1
          ? 'Periods on this day'
          : 'Periods on these days'}
      </AppText>
      <ScrollView nestedScrollEnabled style={styles.box}>
        {data.days.map(day => (
          <View key={day.date}>
            <View style={styles.day}>
              <AppText size={12.5} weight={700}>
                {weekdayDay(day.date)}
              </AppText>
              <AppText
                size={12}
                weight={600}
                color={colors.muted}
                numberOfLines={1}
                style={styles.count}
              >
                {countOf(day)}
              </AppText>
            </View>
            {day.periods.map(p => (
              <View
                key={`${p.side}-${p.label}-${p.period}-${p.subjectName}`}
                style={styles.row}
              >
                <AppText size={13} weight={800} color={colors.link}>
                  {`P${p.period}`}
                </AppText>
                <AppText size={13} weight={600} style={styles.flex}>
                  {[p.label, p.subjectName, p.side].filter(Boolean).join(' · ')}
                </AppText>
                <AppText size={12} color={colors.muted}>
                  {clock12(p.start)}
                </AppText>
              </View>
            ))}
          </View>
        ))}
        {data.moreDays > 0 ? (
          <AppText
            size={12}
            weight={600}
            color={colors.muted}
            style={styles.more}
          >
            {`and ${data.moreDays} more ${data.moreDays === 1 ? 'day' : 'days'}`}
          </AppText>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 6 },
  flex: { flex: 1 },
  box: {
    maxHeight: 230,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  day: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 7,
    paddingHorizontal: 12,
    backgroundColor: '#f1f5f9',
  },
  count: { flexShrink: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  more: { paddingVertical: 8, paddingHorizontal: 12 },
});
