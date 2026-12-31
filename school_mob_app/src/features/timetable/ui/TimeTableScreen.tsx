/** A teacher's own periods, a day at a time: a page of the bottom bar, or opened on the day a notification is about. */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, glass } from '@/core/theme/theme';
import { addDays, todayInIndia, weekdayDay } from '@/core/utils/dates';
import { Periods } from '@/features/home/ui/Periods';
import { AppText } from '@/shared/ui/AppText';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { PageScreen } from '@/shared/ui/Screen';

function Arrow({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.arrow}
    >
      <Icon name={icon} size={18} color={colors.navy} stroke={2.2} />
    </Pressable>
  );
}

export function TimeTableScreen({
  day,
  onBack,
}: {
  /** The day it opens on; today when none is given. */
  day?: string;
  onBack?: () => void;
}) {
  const today = todayInIndia();
  const [date, setDate] = useState(day ?? today);
  return (
    <PageScreen
      title="My periods"
      sub="All my classes"
      onBack={onBack}
      tab={!onBack}
    >
      <View style={styles.days}>
        <Arrow
          icon="back"
          label="Previous day"
          onPress={() => setDate(d => addDays(d, -1))}
        />
        <Pressable style={styles.day} onPress={() => setDate(today)}>
          <AppText size={15} weight={700}>
            {date === today ? 'Today' : weekdayDay(date)}
          </AppText>
        </Pressable>
        <Arrow
          icon="next"
          label="Next day"
          onPress={() => setDate(d => addDays(d, 1))}
        />
      </View>
      <Periods date={date} />
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  days: {
    ...glass,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 6,
    borderRadius: 18,
  },
  day: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  arrow: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e6eeff',
  },
});
