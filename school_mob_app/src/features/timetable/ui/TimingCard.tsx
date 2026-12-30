/**
 * One timing on School timings (2026-12-29, the owner): who follows it, from when to when, how many periods and how many minutes each. "See the
 * day" opens Assembly, Period 1, Period 2, Lunch ... with their times and minutes.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, tones } from '@/core/theme/theme';
import { clock12 } from '@/core/utils/dates';
import { weekdays } from '@/features/pages/format';
import { AppText } from '@/shared/ui/AppText';
import { CardAction, CardActions } from '@/shared/ui/CardAction';
import { Card, IconTile, Pill } from '@/shared/ui/kit';
import {
  classHours,
  dayLines,
  periodLengths,
  schoolHours,
  type TimingCardData,
  type TimingSchedule,
} from '../timingModel';

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.figure}>
      <AppText size={11.5} color={colors.muted}>
        {label}
      </AppText>
      <AppText size={14} weight={700}>
        {value}
      </AppText>
    </View>
  );
}

/** The rows of a day: what, from when to when, and its minutes. */
function DayRows({ schedule }: { schedule: TimingSchedule }) {
  return (
    <View>
      {dayLines(schedule).map((line, i) => (
        <View
          key={i}
          style={[styles.line, !line.period && styles.lineBreak]}
          accessible
        >
          <AppText
            size={13}
            weight={line.period ? 600 : 500}
            color={line.period ? colors.ink : tones.amber[0]}
            style={styles.lineName}
          >
            {line.label}
          </AppText>
          <AppText size={12.5} color={colors.muted} style={styles.lineTime}>
            {line.time}
          </AppText>
          <AppText size={12.5} weight={700} style={styles.lineMinutes}>
            {`${line.minutes} min`}
          </AppText>
        </View>
      ))}
    </View>
  );
}

export function TimingCard({ card }: { card: TimingCardData }) {
  const [open, setOpen] = useState(false);
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <IconTile icon="clock" size={38} />
        <AppText size={16} weight={700} style={styles.flex}>
          {card.title}
        </AppText>
        <Pill text={card.count} />
      </View>
      {card.days.length === 0 && (
        <AppText size={13} color={colors.muted}>
          No timing is set yet.
        </AppText>
      )}
      {card.days.map(({ days, schedule, until, last }) => (
        <View key={days.join('')} style={styles.day}>
          <View>
            <AppText size={19} weight={800}>
              {card.school
                ? schoolHours(schedule, until)
                : classHours(schedule)}
            </AppText>
            <AppText size={12.5} color={colors.muted}>
              {weekdays(days)}
              {last ? ` · ${last} till ${clock12(until ?? '')}` : ''}
            </AppText>
          </View>
          <View style={styles.figures}>
            <Figure
              label="Periods"
              value={`${dayLines(schedule).filter(l => l.period).length}`}
            />
            <Figure label="Period time" value={periodLengths(schedule)} />
          </View>
          {open && <DayRows schedule={schedule} />}
        </View>
      ))}
      {card.classes.length > 0 && (
        <View style={styles.classes}>
          {card.classes.map(line => (
            <View key={line.department ?? ''} style={styles.classLine}>
              <AppText
                size={12.5}
                color={colors.muted}
                style={styles.department}
              >
                {line.department ?? 'Classes'}
              </AppText>
              <AppText size={13} weight={600} style={styles.flex}>
                {line.names}
              </AppText>
            </View>
          ))}
        </View>
      )}
      {card.days.length > 0 && (
        <CardActions>
          <CardAction
            icon="clock"
            title={open ? 'Hide periods' : 'See all periods'}
            label={`${open ? 'Hide' : 'See'} the periods of ${card.title}`}
            quiet
            onPress={() => setOpen(!open)}
          />
        </CardActions>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
  day: { gap: 10 },
  figures: { flexDirection: 'row', gap: 10 },
  figure: {
    flexGrow: 1,
    gap: 2,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: tones.blue[1],
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  lineBreak: { backgroundColor: tones.amber[1] },
  lineName: { width: 78 },
  lineTime: { flex: 1 },
  lineMinutes: { textAlign: 'right' },
  classes: {
    gap: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  classLine: { flexDirection: 'row', gap: 10 },
  department: { width: 92 },
});
