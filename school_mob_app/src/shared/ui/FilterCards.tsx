/** Figures in a row that also narrow the list: pressed, only those are shown; pressed again, all. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, glass, tones, type Tone } from '@/core/theme/theme';
import { AppText } from './AppText';

export function FilterCards<Id extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly { id: Id; name: string; tone: Tone; count: number }[];
  /** The card that is on; null: all are shown. */
  value: Id | null;
  onChange: (id: Id | null) => void;
}) {
  return (
    <View style={styles.cards}>
      {items.map(({ id, name, tone, count }) => {
        const on = value === id;
        const [ink, tint] = tones[tone];
        return (
          <Pressable
            key={id}
            onPress={() => onChange(on ? null : id)}
            accessibilityRole="button"
            accessibilityLabel={`${name}: ${count}`}
            accessibilityState={{ selected: on }}
            style={[
              styles.card,
              on && { backgroundColor: tint, borderColor: ink },
            ]}
          >
            <AppText size={22} weight={800} color={ink}>
              {count}
            </AppText>
            <AppText size={11.5} weight={600} color={colors.muted}>
              {name}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', gap: 10 },
  card: {
    ...glass,
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 18,
  },
});
