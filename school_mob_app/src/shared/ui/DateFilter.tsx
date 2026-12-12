/**
 * The date filter of every page that looks at some days (2026-12-12, owner's picture): ‹ Wed, 16 Dec › · This Week · This Month · This Year ·
 * Custom. The open one is filled and has the arrows beside it: they go back and forward by a day, a week, a month or a year. Custom opens
 * the calendar. One line that scrolls sideways on a narrow phone.
 */
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, glass } from '@/core/theme/theme';
import {
  PERIOD_TAB,
  periodLabel,
  periodOf,
  pickedPeriod,
  stepPeriod,
  type Period,
  type PeriodKind,
} from '@/core/utils/dateRange';
import { AppText } from './AppText';
import { CalendarWindow } from './CalendarWindow';
import { Gradient } from './Gradient';
import { Icon } from './Icon';

const KINDS: Exclude<PeriodKind, 'custom'>[] = ['day', 'week', 'month', 'year'];

const STEP_WORD: Record<PeriodKind, string> = {
  day: 'day',
  week: 'week',
  month: 'month',
  year: 'year',
  custom: 'days',
};

export function DateFilter({
  value,
  today,
  onChange,
  onAll,
  noFuture,
}: {
  /** null: every day (only with `onAll`). */
  value: Period | null;
  today: string;
  onChange: (period: Period) => void;
  /** Shows "All" first: a list that is not about some days until a day is chosen. */
  onAll?: () => void;
  /** Days to come have nothing to show (money, attendance): the arrow stops at today. */
  noFuture?: boolean;
}) {
  const [choosing, setChoosing] = useState(false);
  const line = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const noNext = !!noFuture && !!value && value.to >= today;
  const arrow = (period: Period, by: -1 | 1) => {
    const off = by === 1 && noNext;
    return (
      <Pressable
        onPress={() => onChange(stepPeriod(period, by))}
        disabled={off}
        accessibilityRole="button"
        accessibilityLabel={`${by === 1 ? 'Next' : 'Previous'} ${
          STEP_WORD[period.kind]
        }`}
        accessibilityState={{ disabled: off }}
        hitSlop={6}
        style={[styles.arrow, off && styles.off]}
      >
        <Icon
          name={by === 1 ? 'next' : 'back'}
          size={17}
          stroke={2.2}
          color={colors.navy}
        />
      </Pressable>
    );
  };
  const tab = (kind: PeriodKind) => {
    const on = value?.kind === kind;
    const custom = kind === 'custom';
    const ink = on ? colors.white : colors.muted;
    const label = on && value ? periodLabel(value, today) : PERIOD_TAB[kind];
    const pill = (
      <Pressable
        onPress={() =>
          custom ? setChoosing(true) : onChange(periodOf(kind, today))
        }
        accessibilityRole="button"
        accessibilityLabel={
          custom ? `Custom: ${on ? label : 'calendar'}` : label
        }
        accessibilityState={{ selected: on }}
        style={[styles.pill, on && styles.pillOn]}
      >
        {on && <Gradient kind="button" />}
        <AppText size={13} weight={on ? 700 : 600} color={ink}>
          {label}
        </AppText>
        {custom && <Icon name="cal" size={16} color={ink} />}
      </Pressable>
    );
    return on && value ? (
      <View
        key={kind}
        style={styles.open}
        onLayout={e =>
          line.current?.scrollTo({
            x: Math.max(0, e.nativeEvent.layout.x - 8),
            animated: true,
          })
        }
      >
        {arrow(value, -1)}
        {pill}
        {arrow(value, 1)}
      </View>
    ) : (
      <React.Fragment key={kind}>{pill}</React.Fragment>
    );
  };
  return (
    <View style={styles.box}>
      <ScrollView
        ref={line}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.line}
      >
        {onAll && (
          <Pressable
            onPress={onAll}
            accessibilityRole="button"
            accessibilityLabel="All days"
            accessibilityState={{ selected: !value }}
            style={[styles.pill, !value && styles.pillOn]}
          >
            {!value && <Gradient kind="button" />}
            <AppText
              size={13}
              weight={value ? 600 : 700}
              color={value ? colors.muted : colors.white}
            >
              All
            </AppText>
          </Pressable>
        )}
        {KINDS.map(tab)}
        {tab('custom')}
      </ScrollView>
      {choosing && (
        <CalendarWindow
          title="Choose the days"
          days={value ?? { from: '', to: '' }}
          today={today}
          max={noFuture ? today : undefined}
          onPick={days => {
            setChoosing(false);
            onChange(pickedPeriod(days));
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { ...glass, borderRadius: 18, overflow: 'hidden' },
  line: { alignItems: 'center', gap: 2, padding: 5 },
  open: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  arrow: {
    width: 34,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  off: { opacity: 0.3 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 13,
    overflow: 'hidden',
  },
  pillOn: { backgroundColor: '#1b46b4' },
});
