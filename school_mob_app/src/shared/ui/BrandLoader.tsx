/**
 * The EduCentrex mark (cap, heart and open book) that waits with the user: while the app opens and while signing in. Drawn from
 * assets/image/School_Mob_Loading.svg (change both together), breathing gently.
 */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors, shadows } from '@/core/theme/theme';
import { BrandPicture } from '@/shared/ui/BrandPicture';

/** On a white tile, so the blue cap shows on the dark pages. */
export function BrandLoader({
  label = 'Loading',
  size = 120,
}: {
  label?: string;
  size?: number;
}) {
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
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
      <Animated.View
        style={{
          transform: [
            {
              scale: beat.interpolate({
                inputRange: [0, 1],
                outputRange: [0.88, 1.06],
              }),
            },
          ],
        }}
      >
        <BrandPicture width={size * 0.82} />
      </Animated.View>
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
