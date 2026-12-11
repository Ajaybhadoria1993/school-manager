/**
 * The plain strip under Android's own Back, Home and Recents (2026-12-10, owner: "niche se thoda space rakhna jisse Android ke button proper
 * dikhe"): the app draws edge to edge, so every page and window keeps this part for them.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/core/theme/theme';

export function NavArea() {
  const insets = useSafeAreaInsets();
  return (
    <View
      testID="nav-area"
      pointerEvents="none"
      style={[styles.area, { height: insets.bottom }]}
    />
  );
}

const styles = StyleSheet.create({
  area: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.white,
  },
});
