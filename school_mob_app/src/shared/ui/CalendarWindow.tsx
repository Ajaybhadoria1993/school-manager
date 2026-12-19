/**
 * The calendar that opens from a date: one month at a time, with arrows for the month and the year. `single`: a tap on a day is the answer.
 * Otherwise the first tap is the first day and the second the last; Show takes them (one tap and Show is that one day).
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, tones } from '@/core/theme/theme';
import {
  daysLabel,
  MONTH_NAMES,
  monthCells,
  quickDays,
  shiftMonth,
  type Days,
} from '@/core/utils/dateRange';
import { longDay } from '@/core/utils/dates';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { SheetWindow } from './SheetWindow';

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function Arrow({
  label,
  next,
  twice,
  off,
  onPress,
}: {
  label: string;
  next?: boolean;
  /** Two arrows: a whole year. */
  twice?: boolean;
  off?: boolean;
  onPress: () => void;
}) {
  const icon = next ? 'next' : 'back';
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off }}
      hitSlop={4}
      style={[styles.arrow, off && styles.off]}
    >
      <Icon name={icon} size={16} stroke={2.2} color={colors.navy} />
      {twice && (
        <View style={styles.second}>
          <Icon name={icon} size={16} stroke={2.2} color={colors.navy} />
        </View>
      )}
    </Pressable>
  );
}

export function CalendarWindow({
  title,
  days,
  today,
  min,
  max,
  off: dayOff,
  single,
  onPick,
  onClose,
}: {
  title: string;
  /** The days open now ('' when none is chosen yet). */
  days: Days;
  today: string;
  min?: string;
  max?: string;
  /** Days that cannot be tapped (no school). */
  off?: (day: string) => boolean;
  single?: boolean;
  onPick: (days: Days) => void;
  onClose: () => void;
}) {
  // With no day yet and every day before `min` closed, a month of closed days is not where to open.
  const [month, setMonth] = useState(
    (days.to || max || (min && min > today ? min : today)).slice(0, 7),
  );
  const [from, setFrom] = useState(days.from);
  /** '' after the first tap, until the last day is tapped. */
  const [to, setTo] = useState(days.to);
  const closed = (day: string) =>
    (!!min && day < min) || (!!max && day > max) || !!dayOff?.(day);
  const tap = (day: string) => {
    if (single) {
      onPick({ from: day, to: day });
      return;
    }
    if (!from || to || day < from) {
      setFrom(day);
      setTo('');
    } else {
      setTo(day);
    }
  };
  const noLater = !!max && shiftMonth(month, 1) > max.slice(0, 7);
  const noEarlier = !!min && shiftMonth(month, -1) < min.slice(0, 7);
  const move = (by: number) => {
    const next = shiftMonth(month, by);
    setMonth(
      max && next > max.slice(0, 7)
        ? max.slice(0, 7)
        : min && next < min.slice(0, 7)
        ? min.slice(0, 7)
        : next,
    );
  };
  const chosen: Days = { from, to: to || from };
  const cells = monthCells(month);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) =>
    cells.slice(i * 7, i * 7 + 7),
  );
  return (
    <SheetWindow
      title={title}
      sub={
        single
          ? days.from
            ? longDay(days.from)
            : undefined
          : from && !to
          ? `${longDay(from)} – tap the last day`
          : from
          ? daysLabel(chosen)
          : 'Tap the first day'
      }
      onClose={onClose}
    >
      {!single && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quick}
        >
          {quickDays(today)
            .filter(q => !closed(q.days.from))
            .map(q => (
              <Pressable
                key={q.label}
                accessibilityRole="button"
                accessibilityLabel={q.label}
                onPress={() =>
                  onPick({
                    from: q.days.from,
                    to: max && q.days.to > max ? max : q.days.to,
                  })
                }
                style={styles.chip}
              >
                <AppText size={12.5} weight={600}>
                  {q.label}
                </AppText>
              </Pressable>
            ))}
        </ScrollView>
      )}
      <View style={styles.head}>
        <Arrow
          label="Previous year"
          twice
          off={noEarlier}
          onPress={() => move(-12)}
        />
        <Arrow
          label="Previous month"
          off={noEarlier}
          onPress={() => move(-1)}
        />
        <AppText size={15} weight={700} style={styles.month}>
          {`${MONTH_NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`}
        </AppText>
        <Arrow label="Next month" next off={noLater} onPress={() => move(1)} />
        <Arrow
          label="Next year"
          next
          twice
          off={noLater}
          onPress={() => move(12)}
        />
      </View>
      <View style={styles.week}>
        {WEEK.map((letter, i) => (
          <AppText
            key={i}
            size={11.5}
            weight={700}
            color={i === 6 ? colors.danger : colors.muted}
            style={styles.letter}
          >
            {letter}
          </AppText>
        ))}
      </View>
      {weeks.map(week => (
        <View key={week.find(Boolean)} style={styles.week}>
          {week.map((day, i) => {
            if (!day) {
              return <View key={`empty-${i}`} style={styles.cell} />;
            }
            const off = closed(day);
            const edge = !!from && (day === from || day === chosen.to);
            const inside = !!from && day > from && day < chosen.to;
            return (
              <Pressable
                key={day}
                onPress={() => tap(day)}
                disabled={off}
                accessibilityRole="button"
                accessibilityLabel={longDay(day)}
                accessibilityState={{ selected: edge || inside, disabled: off }}
                style={[styles.cell, inside && styles.inside]}
              >
                <View
                  style={[
                    styles.day,
                    day === today && styles.today,
                    edge && styles.edge,
                  ]}
                >
                  <AppText
                    size={14}
                    weight={edge || day === today ? 700 : 500}
                    color={
                      edge
                        ? colors.white
                        : off
                        ? colors.chevron
                        : i === 6
                        ? colors.danger
                        : colors.ink
                    }
                  >
                    {Number(day.slice(8))}
                  </AppText>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      {!single && (
        <AppButton
          title={from ? `Show ${daysLabel(chosen)}` : 'Show'}
          icon="check"
          disabled={!from}
          onPress={() => onPick(chosen)}
        />
      )}
    </SheetWindow>
  );
}

const styles = StyleSheet.create({
  quick: { gap: 8 },
  chip: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  month: { flex: 1, textAlign: 'center' },
  arrow: {
    width: 40,
    height: 40,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tones.blue[1],
  },
  second: { marginLeft: -9 },
  off: { opacity: 0.35 },
  week: { flexDirection: 'row' },
  letter: { flex: 1, textAlign: 'center' },
  cell: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inside: { backgroundColor: tones.blue[1] },
  day: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  today: { borderWidth: 1.5, borderColor: colors.link },
  edge: { backgroundColor: colors.link },
});
