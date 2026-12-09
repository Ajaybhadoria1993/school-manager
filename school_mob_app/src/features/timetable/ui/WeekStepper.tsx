/** The month and the dates of one week with an arrow each side (2026-12-09): the arrows read the week before or after; "Back to this week" returns. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, glass } from '@/core/theme/theme';
import { addDays } from '@/core/utils/dates';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { dateOfDay, monthTitle, weekOfDate, weekRangeLabel } from '../classModel';

export function WeekStepper({
  date,
  today,
  onChange,
}: {
  /** Any day of the week on show. */
  date: string;
  today: string;
  onChange: (date: string) => void;
}) {
  const here = dateOfDay(date, 1) === dateOfDay(today, 1);
  return (
    <View style={styles.stepper}>
      <Pressable
        onPress={() => onChange(addDays(date, -7))}
        accessibilityRole="button"
        accessibilityLabel="Previous week"
        hitSlop={8}
        style={styles.arrow}
      >
        <Icon name="back" size={18} />
      </Pressable>
      <Pressable
        onPress={() => onChange(today)}
        disabled={here}
        accessibilityRole="button"
        accessibilityLabel="Go to this week"
        style={styles.middle}
      >
        <AppText size={14} weight={700}>
          {monthTitle(date)}
        </AppText>
        <AppText size={12} color={colors.muted}>
          {`Week ${weekOfDate(date)} · ${weekRangeLabel(date)}`}
        </AppText>
        {!here && (
          <AppText size={11} weight={700} color={colors.link}>
            Back to this week
          </AppText>
        )}
      </Pressable>
      <Pressable
        onPress={() => onChange(addDays(date, 7))}
        accessibilityRole="button"
        accessibilityLabel="Next week"
        hitSlop={8}
        style={styles.arrow}
      >
        <Icon name="next" size={18} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: {
    ...glass,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    padding: 6,
  },
  arrow: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middle: {
    flex: 1,
    alignItems: 'center',
    minHeight: 42,
    justifyContent: 'center',
  },
});
