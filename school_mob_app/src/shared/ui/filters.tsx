/** The search box and the class chips the list pages share. */
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { colors, font, glass, tones } from '@/core/theme/theme';
import { AppText } from './AppText';
import { Gradient } from './Gradient';
import { Icon } from './Icon';

const TYPING_MS = 350;

/** The text once the typing has stopped: the server is asked then, not at every letter. */
export function useSettled(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const wait = setTimeout(() => setSettled(value), TYPING_MS);
    return () => clearTimeout(wait);
  }, [value]);
  return settled;
}

export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
}) {
  return (
    <View style={styles.search}>
      <Icon name="search" size={18} color={colors.muted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.chevron}
        accessibilityLabel={placeholder}
        autoCorrect={false}
        maxLength={60}
        maxFontSizeMultiplier={1.3}
        style={styles.input}
      />
    </View>
  );
}

/** A small round number on a tab or a chip: how many wait there. Nothing for none. */
function Count({ value, on }: { value?: number; on: boolean }) {
  return value ? (
    <View style={[styles.count, on && styles.countOn]}>
      <AppText size={10.5} weight={800} color={on ? colors.navy : colors.white}>
        {value > 99 ? '99+' : value}
      </AppText>
    </View>
  ) : null;
}

const counted = (label: string, count?: number) =>
  count ? `${label}, ${count}` : label;

/** "All classes" and then one chip for each class. */
export function ClassChips({
  classes,
  value,
  onChange,
  allLabel = 'All classes',
  count,
}: {
  /** `done`: over, said by a green tick (an exam that has been held). */
  classes: { id: string; name: string; done?: boolean }[];
  value: string | null;
  onChange: (id: string | null) => void;
  /** The first chip, for every class; `null` leaves it out. */
  allLabel?: string | null;
  /** The number on a chip (`null`: the first). */
  count?: (id: string | null) => number | undefined;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      {[
        ...(allLabel === null
          ? []
          : [{ id: null, name: allLabel, done: false }]),
        ...classes,
      ].map(item => {
        const on = item.id === value;
        return (
          <Pressable
            key={item.id ?? ''}
            onPress={() => onChange(item.id)}
            accessibilityRole="button"
            accessibilityLabel={counted(
              item.done ? `${item.name}, over` : item.name,
              count?.(item.id),
            )}
            accessibilityState={{ selected: on }}
            style={[
              styles.chip,
              item.done && styles.chipDone,
              on && styles.chipOn,
            ]}
          >
            {item.done && (
              <Icon
                name="check"
                size={14}
                color={on ? colors.navy : tones.green[0]}
                stroke={2.8}
              />
            )}
            <AppText size={12.5} weight={700}>
              {item.name}
            </AppText>
            <Count value={count?.(item.id)} on={on} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Two or three choices in one white bar; the open one is blue. */
export function Segments<K extends string>({
  items,
  value,
  onChange,
}: {
  items: { key: K; label: string; count?: number }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <View style={styles.segments} accessibilityRole="tablist">
      {items.map(item => {
        const on = item.key === value;
        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            accessibilityRole="tab"
            accessibilityLabel={counted(item.label, item.count)}
            accessibilityState={{ selected: on }}
            style={[
              styles.segment,
              // Five do not fit in equal parts on a small phone: each is then as wide as its word.
              items.length > 4 ? styles.segmentFit : styles.segmentEven,
              on && styles.segmentOn,
            ]}
          >
            {on && <Gradient kind="button" />}
            <AppText
              size={12.5}
              weight={700}
              color={on ? colors.white : colors.muted}
              numberOfLines={1}
            >
              {item.label}
            </AppText>
            <Count value={item.count} on={on} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segments: { ...glass, flexDirection: 'row', padding: 4, borderRadius: 18 },
  segmentEven: { flex: 1 },
  segmentFit: { flexGrow: 1, flexShrink: 1, paddingHorizontal: 5 },
  segment: {
    minHeight: 38,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    overflow: 'hidden',
  },
  segmentOn: { backgroundColor: '#1b46b4' },
  search: {
    ...glass,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 18,
  },
  input: {
    flex: 1,
    ...font(400),
    fontSize: 14,
    color: colors.ink,
    paddingVertical: 8,
    paddingHorizontal: 0,
  },
  chips: { gap: 8, paddingVertical: 2 },
  chip: {
    ...glass,
    // A shadow would be cut by the row that scrolls sideways.
    boxShadow: undefined,
    borderColor: colors.border,
    minHeight: 34,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  count: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
  },
  countOn: { backgroundColor: colors.white },
  chipDone: { backgroundColor: tones.green[1], borderColor: tones.green[0] },
  chipOn: { backgroundColor: colors.orange, borderColor: colors.orange },
});
