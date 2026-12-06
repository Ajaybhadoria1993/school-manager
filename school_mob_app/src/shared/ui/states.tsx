/** Waiting, failed and empty, the same on every page. */
import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, glass } from '@/core/theme/theme';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { Card, IconTile } from './kit';
import type { IconName } from './Icon';

export function Skeleton({ height = 62 }: { height?: number }) {
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.View
      accessibilityLabel="Loading"
      style={[styles.skeleton, { height, opacity }]}
    />
  );
}

export function ErrorCard({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <Card style={styles.state}>
      <AppText weight={600} color={colors.muted} style={styles.text}>
        {apiErrorMessage(error)}
      </AppText>
      <AppButton title="Try again" onPress={onRetry} ghost />
    </Card>
  );
}

export function EmptyCard({ icon, text }: { icon: IconName; text: string }) {
  return (
    <Card style={styles.state}>
      <IconTile icon={icon} size={52} />
      <AppText weight={600} color={colors.muted} style={styles.text}>
        {text}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  skeleton: { ...glass, borderRadius: 20 },
  state: { alignItems: 'center', gap: 12, paddingVertical: 20 },
  text: { textAlign: 'center' },
});
