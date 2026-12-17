/** The small button at the right of a card or row: Admit card, Syllabus, Receipt. */
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { tones } from '@/core/theme/theme';
import { AppText } from './AppText';

export function CardAction({
  title,
  label,
  onPress,
}: {
  title: string;
  /** What a screen reader says, when the word alone is not enough. */
  label?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      hitSlop={6}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <AppText size={12.5} weight={700} color={tones.brand[0]}>
        {title}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: tones.brand[1],
  },
  pressed: { opacity: 0.7 },
});
