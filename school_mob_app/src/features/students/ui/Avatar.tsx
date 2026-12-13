import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';

/** A student's initials in a circle. */
export function Avatar({ text, size = 42 }: { text: string; size?: number }) {
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <AppText size={Math.round(size / 3)} weight={800} color={colors.link}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e6eeff',
  },
});
