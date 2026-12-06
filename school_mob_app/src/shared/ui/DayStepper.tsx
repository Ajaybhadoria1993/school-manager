/** One day with an arrow each side; never past today. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, glass } from '@/core/theme/theme';
import { addDays, weekdayDay } from '@/core/utils/dates';
import { AppText } from './AppText';
import { Icon } from './Icon';

export function DayStepper({
  date,
  today,
  onChange,
  name,
  min,
  future,
}: {
  date: string;
  today: string;
  onChange: (date: string) => void;
  /** Said before "previous day" and "next day", when a page has two steppers. */
  name?: string;
  /** The earliest day the arrow goes back to. */
  min?: string;
  /** Days to come may be chosen (a leave); the default stops at today. */
  future?: boolean;
}) {
  const noNext = !future && date >= today;
  const noPrevious = !!min && date <= min;
  const word = (what: string) => (name ? `${name}: ${what}` : what);
  return (
    <View style={styles.stepper}>
      <Pressable
        onPress={() => onChange(addDays(date, -1))}
        disabled={noPrevious}
        accessibilityRole="button"
        accessibilityLabel={word(name ? 'previous day' : 'Previous day')}
        accessibilityState={{ disabled: noPrevious }}
        hitSlop={8}
        style={[styles.arrow, noPrevious && styles.off]}
      >
        <Icon name="back" size={18} />
      </Pressable>
      <Pressable
        onPress={() => onChange(today)}
        disabled={date === today}
        accessibilityRole="button"
        accessibilityLabel="Go to today"
        style={styles.stepperDay}
      >
        <AppText size={14} weight={700}>
          {weekdayDay(date)}
        </AppText>
        {date !== today && !future && (
          <AppText size={11} weight={700} color={colors.link}>
            Back to today
          </AppText>
        )}
      </Pressable>
      <Pressable
        onPress={() => onChange(addDays(date, 1))}
        disabled={noNext}
        accessibilityRole="button"
        accessibilityLabel={word(name ? 'next day' : 'Next day')}
        accessibilityState={{ disabled: noNext }}
        hitSlop={8}
        style={[styles.arrow, noNext && styles.off]}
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
  off: { opacity: 0.3 },
  stepperDay: {
    flex: 1,
    alignItems: 'center',
    minHeight: 42,
    justifyContent: 'center',
  },
});
