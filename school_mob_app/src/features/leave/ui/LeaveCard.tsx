/** One of my leaves: its days, how it stands, the reason I gave and the school's answer with its reason. On My leave and on the home. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { Card, Pill } from '@/shared/ui/kit';
import {
  answerLine,
  leaveDays,
  STATUS_TONE,
  STATUS_WORD,
  type StaffLeave,
} from '../model';

export function LeaveCard({
  leave,
  onPress,
  children,
}: {
  leave: StaffLeave;
  /** Where it leads (the home's opens My leave). */
  onPress?: () => void;
  /** Its button (Take it back). */
  children?: React.ReactNode;
}) {
  const answer = answerLine(leave);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Card style={styles.card}>
        <View style={styles.head}>
          <AppText size={14} weight={700} style={styles.flex}>
            {leaveDays(leave)}
          </AppText>
          <Pill
            text={STATUS_WORD[leave.status]}
            tone={STATUS_TONE[leave.status]}
          />
        </View>
        <AppText size={13}>{leave.reason}</AppText>
        {answer ? (
          <AppText size={12} weight={600} color={colors.muted}>
            {answer}
          </AppText>
        ) : null}
        {children}
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pressed: { opacity: 0.7 },
});
