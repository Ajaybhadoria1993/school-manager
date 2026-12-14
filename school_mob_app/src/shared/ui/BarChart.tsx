/**
 * Upright bars with no chart library: one colour; the tallest amount is written at the top, and a tapped bar says itself there (a phone
 * has nothing to point with). The whole column is the target, not only the bar.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, tones } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Card } from './kit';

export interface Bar {
  key: string;
  /** Said when the bar is tapped. */
  label: string;
  /** The short word under it. */
  tick: string;
  value: number;
  /** The value in words ("2 h 15 min"). */
  text: string;
}

const HEIGHT = 110;

export function BarChart({ title, bars }: { title: string; bars: Bar[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const tallest = bars.reduce<Bar | null>(
    (top, b) => (!top || b.value > top.value ? b : top),
    null,
  );
  const chosen = bars.find(b => b.key === picked);
  const max = tallest?.value || 1;
  // About five names under the bars, however many bars there are.
  const every = Math.ceil(bars.length / 5) || 1;
  return (
    <Card style={styles.card}>
      <AppText size={14} weight={700} accessibilityRole="header">
        {title}
      </AppText>
      <AppText size={12} color={colors.muted}>
        {chosen
          ? `${chosen.label} · ${chosen.text}`
          : `Highest ${tallest?.value ? tallest.text : '0 min'}`}
      </AppText>
      <View style={styles.bars}>
        {bars.map(bar => (
          <Pressable
            key={bar.key}
            accessibilityRole="button"
            accessibilityLabel={`${bar.label}: ${bar.text}`}
            onPress={() => setPicked(bar.key)}
            style={styles.column}
          >
            <View
              style={[
                styles.bar,
                {
                  height: bar.value > 0 ? Math.max(2, (bar.value / max) * HEIGHT) : 0,
                  backgroundColor: tones.blue[0],
                  opacity: picked && picked !== bar.key ? 0.45 : 1,
                },
              ]}
            />
          </Pressable>
        ))}
      </View>
      <View style={styles.ticks}>
        {bars.map((bar, i) =>
          i % every === 0 ? (
            <AppText
              key={bar.key}
              size={10}
              color={colors.muted}
              numberOfLines={1}
              style={[styles.tick, { left: `${(i / bars.length) * 100}%` }]}
            >
              {bar.tick}
            </AppText>
          ) : null,
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 4 },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    height: HEIGHT,
    marginTop: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  column: {
    flex: 1,
    height: HEIGHT,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    maxWidth: 22,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  ticks: { height: 16 },
  tick: { position: 'absolute', width: 48 },
});
