/** The EduCentrex picture that waits with the parent, breathing gently. */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors, shadows } from '@/core/theme/theme';

const LOGO = require('@assets/image/logo.png');

export function BrandLoader({
  label = 'Loading',
  size = 120,
}: {
  label?: string;
  size?: number;
}) {
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const half = {
      duration: 650,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
    };
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(beat, { ...half, toValue: 1 }),
        Animated.timing(beat, { ...half, toValue: 0 }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [beat]);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: size / 3.4 },
      ]}
    >
      <Animated.Image
        source={LOGO}
        resizeMode="contain"
        style={{
          width: size * 0.72,
          height: size * 0.72,
          transform: [
            {
              scale: beat.interpolate({
                inputRange: [0, 1],
                outputRange: [0.9, 1.06],
              }),
            },
          ],
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    ...shadows.logo,
  },
});
