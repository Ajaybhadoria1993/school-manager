/** The round see-through button of a page's header (Back, Notifications, History). */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export function GlassButton({
  icon,
  label,
  onPress,
  count,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Unread, shown as an orange dot with the number. */
  count?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count} new` : label}
      style={({ pressed }) => [styles.glassButton, pressed && styles.pressed]}
    >
      <Icon name={icon} size={20} color={colors.white} />
      {count ? (
        <View style={styles.count}>
          <AppText size={10} weight={800}>
            {count > 9 ? '9+' : count}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  glassButton: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.30)',
  },
  count: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.orange,
  },
  pressed: { opacity: 0.7 },
});
