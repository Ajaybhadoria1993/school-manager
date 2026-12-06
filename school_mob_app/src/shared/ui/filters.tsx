/** The search box and the class chips the list pages share. */
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { colors, font, glass } from '@/core/theme/theme';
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

/** "All classes" and then one chip for each class. */
export function ClassChips({
  classes,
  value,
  onChange,
  allLabel = 'All classes',
}: {
  classes: { id: string; name: string }[];
  value: string | null;
  onChange: (id: string | null) => void;
  /** The first chip, for every class; `null` leaves it out. */
  allLabel?: string | null;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      {[
        ...(allLabel === null ? [] : [{ id: null, name: allLabel }]),
        ...classes,
      ].map(item => {
        const on = item.id === value;
        return (
          <Pressable
            key={item.id ?? 'all'}
            onPress={() => onChange(item.id)}
            accessibilityRole="button"
            accessibilityLabel={item.name}
            accessibilityState={{ selected: on }}
            style={[styles.chip, on && styles.chipOn]}
          >
            <AppText size={12.5} weight={700}>
              {item.name}
            </AppText>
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
  items: { key: K; label: string }[];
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
            accessibilityLabel={item.label}
            accessibilityState={{ selected: on }}
            style={[styles.segment, on && styles.segmentOn]}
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
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segments: { ...glass, flexDirection: 'row', padding: 4, borderRadius: 18 },
  segment: {
    flex: 1,
    minHeight: 38,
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
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  chipOn: { backgroundColor: colors.orange, borderColor: colors.orange },
});
