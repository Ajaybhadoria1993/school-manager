/** One month with an arrow each side. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { glass } from '@/core/theme/theme';
import { MONTH_NAMES, shiftMonth } from '@/core/utils/dateRange';
import { AppText } from './AppText';
import { Icon } from './Icon';

export function MonthStepper({
  month,
  onChange,
  min,
  max,
}: {
  month: string;
  onChange: (month: string) => void;
  min?: string;
  max?: string;
}) {
  const noPrevious = !!min && month <= min;
  const noNext = !!max && month >= max;
  return (
    <View style={styles.stepper}>
      <Pressable
        onPress={() => onChange(shiftMonth(month, -1))}
        disabled={noPrevious}
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        accessibilityState={{ disabled: noPrevious }}
        style={[styles.arrow, noPrevious && styles.off]}
      >
        <Icon name="back" size={18} />
      </Pressable>
      <AppText size={15} weight={700} style={styles.name}>
        {`${MONTH_NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`}
      </AppText>
      <Pressable
        onPress={() => onChange(shiftMonth(month, 1))}
        disabled={noNext}
        accessibilityRole="button"
        accessibilityLabel="Next month"
        accessibilityState={{ disabled: noNext }}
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  off: { opacity: 0.3 },
  name: { flex: 1, textAlign: 'center' },
});
