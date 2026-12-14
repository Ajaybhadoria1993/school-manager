import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { colors, shadows } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Gradient } from './Gradient';
import { Icon, type IconName } from './Icon';

export function AppButton({
  title,
  onPress,
  icon,
  iconAfter,
  ghost,
  loading,
  disabled,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  /** An icon after the title (the arrow of Sign in). */
  iconAfter?: IconName;
  /** The quiet white button beside a main one. */
  ghost?: boolean;
  loading?: boolean;
  disabled?: boolean;
  /** What a screen reader says, when the title alone is not enough (one of several Cleared buttons). */
  accessibilityLabel?: string;
}) {
  const ink = ghost ? colors.ink : colors.white;
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        ghost ? styles.ghost : shadows.button,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {!ghost && (
        <View style={styles.fill}>
          <Gradient kind="button" />
        </View>
      )}
      {loading ? (
        <ActivityIndicator color={ink} />
      ) : (
        <>
          {icon && <Icon name={icon} size={18} color={ink} />}
          <AppText size={15} weight={700} color={ink} numberOfLines={1}>
            {title}
          </AppText>
          {iconAfter && <Icon name={iconAfter} size={18} color={ink} />}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: 17,
  },
  fill: { ...StyleSheet.absoluteFill, borderRadius: 17, overflow: 'hidden' },
  ghost: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#cfdaf0',
  },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.55 },
});
