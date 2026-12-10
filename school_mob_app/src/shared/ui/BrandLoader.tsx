/**
 * The EduShiksha picture (cap over a book) that waits with the user: while the app opens and while signing in. Drawn from
 * assets/image/School_Mob_Loading.svg (change both together), breathing gently.
 */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import { colors, shadows } from '@/core/theme/theme';

function Picture({ size }: { size: number }) {
  return (
    <Svg width={size} height={(size * 94) / 108} viewBox="10 20 108 94">
      <Defs>
        <LinearGradient id="cap" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#2F7BFF" />
          <Stop offset="1" stopColor="#0A2A9A" />
        </LinearGradient>
        <LinearGradient id="book" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFB02E" />
          <Stop offset="1" stopColor="#FF6A00" />
        </LinearGradient>
      </Defs>
      <Path d="M38 58v15c0 9 11 15 26 15s26-6 26-15V58L64 70z" fill="#0F3BBF" />
      <Path d="M64 26 112 47 64 68 16 47z" fill="url(#cap)" />
      <Path
        d="M104 50v22"
        stroke="#FFA21F"
        strokeWidth={4}
        strokeLinecap="round"
      />
      <Circle cx={104} cy={77} r={5} fill="#FF7A00" />
      <Path
        d="M26 98c13-7 26-7 38 0 12-7 25-7 38 0v8c-13-7-26-7-38 0-12-7-25-7-38 0z"
        fill="url(#book)"
      />
    </Svg>
  );
}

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
        <Picture size={size * 0.72} />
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
