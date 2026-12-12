/**
 * One day with an arrow each side; never past today unless `future`. A tap on the day opens the calendar (2026-12-12), so a day months back is
 * two taps away; on another day than today, Today goes back to it.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, glass } from '@/core/theme/theme';
import { addDays, weekdayDay } from '@/core/utils/dates';
import { AppText } from './AppText';
import { CalendarWindow } from './CalendarWindow';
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
  const [choosing, setChoosing] = useState(false);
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
        onPress={() => setChoosing(true)}
        accessibilityRole="button"
        accessibilityLabel={word(name ? 'calendar' : 'Open the calendar')}
        style={styles.stepperDay}
      >
        <Icon name="cal" size={16} color={colors.link} />
        <AppText size={14} weight={700}>
          {weekdayDay(date)}
        </AppText>
      </Pressable>
      {date !== today && !future && (
        <Pressable
          onPress={() => onChange(today)}
          accessibilityRole="button"
          accessibilityLabel="Go to today"
          hitSlop={8}
          style={styles.back}
        >
          <AppText size={12.5} weight={700} color={colors.link}>
            Today
          </AppText>
        </Pressable>
      )}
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
      {choosing && (
        <CalendarWindow
          title={name ?? 'Choose the day'}
          days={{ from: date, to: date }}
          today={today}
          min={min}
          max={future ? undefined : today}
          single
          onPick={days => {
            setChoosing(false);
            onChange(days.from);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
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
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    minHeight: 42,
    justifyContent: 'center',
  },
  back: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 6 },
});
