/**
 * A small button inside a card: what one line of it can do. Filled or with a
 * border, never the soft colour of a Pill: that reads as a tag (2026-12-30, the owner).
 */
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { colors, tones } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export function SmallButton({
  icon,
  label,
  says,
  look,
  disabled,
  onPress,
}: {
  icon?: IconName;
  label: string;
  /** What a screen reader says: which line it is about. */
  says: string;
  /** main: what the line is for (Complete). plain: beside it (Edit, Undo). red: takes away. */
  look: 'main' | 'plain' | 'red';
  disabled?: boolean;
  onPress: () => void;
}) {
  const ink = { main: colors.white, plain: colors.ink, red: tones.red[0] }[look];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={says}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={6}
      style={({ pressed }) => [
        styles.small,
        styles[look],
        (pressed || disabled) && styles.dim,
      ]}
    >
      {icon && <Icon name={icon} size={14} color={ink} stroke={2.2} />}
      <AppText size={13} weight={700} color={ink}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  small: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  main: { backgroundColor: colors.link, borderColor: colors.link },
  plain: { backgroundColor: colors.white, borderColor: '#b9c8e6' },
  red: { backgroundColor: colors.white, borderColor: '#f0b4b4' },
  dim: { opacity: 0.6 },
});
