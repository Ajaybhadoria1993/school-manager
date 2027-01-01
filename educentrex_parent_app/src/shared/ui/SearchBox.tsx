/** The box a list is searched in. */
import React from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { colors, font, glass } from '@/core/theme/theme';
import { Icon } from './Icon';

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
    <View style={styles.box}>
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

const styles = StyleSheet.create({
  box: {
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
});
