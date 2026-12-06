/** The floating bar: the open tab is a navy box with an orange dash. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, layout, shadows } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export interface BarItem<K extends string = string> {
  key: K;
  label: string;
  icon: IconName;
}

export function BottomBar<K extends string>({
  items,
  active,
  onSelect,
}: {
  items: readonly BarItem<K>[];
  active: K;
  onSelect: (key: K) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.bar, { bottom: insets.bottom + layout.barMargin }]}
      accessibilityRole="tablist"
    >
      {items.map(item => {
        const on = item.key === active;
        const ink = on ? colors.white : colors.muted;
        return (
          <Pressable
            key={item.key}
            onPress={() => onSelect(item.key)}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: on }}
            style={[styles.item, on && styles.on]}
          >
            <Icon name={item.icon} size={21} color={ink} />
            <AppText
              size={10.5}
              weight={700}
              color={ink}
              numberOfLines={1}
              maxFontSizeMultiplier={1}
            >
              {item.label}
            </AppText>
            {on && <View style={styles.dash} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: layout.barMargin,
    right: layout.barMargin,
    height: layout.barHeight,
    flexDirection: 'row',
    gap: 2,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderWidth: 1,
    borderColor: colors.white,
    ...shadows.bar,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 19,
  },
  on: { backgroundColor: colors.navy, ...shadows.barItem },
  dash: {
    width: 16,
    height: 3,
    borderRadius: 99,
    backgroundColor: colors.orange,
  },
});
