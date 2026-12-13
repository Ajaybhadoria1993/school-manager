/** The buttons side by side at the foot of a card that holds something written (CW & Homework, My papers): Preview, Change, Write. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, tones } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export function CardActions({ children }: { children: React.ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

export function CardAction({
  icon,
  title,
  label,
  quiet,
  onPress,
}: {
  icon: IconName;
  title: string;
  /** What a screen reader says: the button's word and what it is of. */
  label: string;
  quiet?: boolean;
  onPress: () => void;
}) {
  const ink = quiet ? colors.link : colors.white;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.button, quiet && styles.quiet]}
    >
      <Icon name={icon} size={17} color={ink} />
      <AppText size={13} weight={700} color={ink}>
        {title}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  button: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 16,
    backgroundColor: tones.blue[0],
  },
  quiet: { backgroundColor: tones.blue[1] },
});
