import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { FEATURE_OFF_WORDS, useFeatureOff } from '@/core/features/features';

/** A control of a switched off feature: still there, grey, and dead to the finger. */
export function FeatureGate({
  features,
  style,
  children,
}: {
  features: string[];
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  if (!useFeatureOff(...features)) {
    return <>{children}</>;
  }
  return (
    <View
      style={[style, styles.off]}
      pointerEvents="none"
      accessibilityState={{ disabled: true }}
      accessibilityHint={FEATURE_OFF_WORDS}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  off: { opacity: 0.45, filter: [{ grayscale: 1 }] },
});
