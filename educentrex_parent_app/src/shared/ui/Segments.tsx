/** Two or three views of one page. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, glass } from '@/core/theme/theme';
import { AppText } from './AppText';

export function Segments<K extends string>({
  items,
  active,
  onSelect,
}: {
  items: readonly { key: K; label: string }[];
  active: K;
  onSelect: (key: K) => void;
}) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {items.map(item => {
        const on = item.key === active;
        return (
          <Pressable
            key={item.key}
            onPress={() => onSelect(item.key)}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: on }}
            style={[styles.item, on && styles.on]}
          >
            <AppText
              size={13}
              weight={700}
              color={on ? colors.white : colors.muted}
            >
              {item.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { ...glass, flexDirection: 'row', gap: 4, padding: 5, borderRadius: 18 },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
    borderRadius: 14,
  },
  on: { backgroundColor: colors.navy },
});
