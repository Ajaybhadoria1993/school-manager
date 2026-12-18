/** Gradients drawn with react-native-svg (no extra native library). */
import React, { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { colors, gradients } from '@/core/theme/theme';

/** A 135° gradient filling its parent (which clips the corners). */
export function Gradient({ kind }: { kind: keyof typeof gradients }) {
  const id = useId();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            {gradients[kind].map(stop => (
              <Stop
                key={stop.offset}
                offset={stop.offset}
                stopColor={stop.color}
              />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const BLOBS = [
  { key: 'a', cx: '100%', cy: '22%', r: 230, color: '#a78bfa', opacity: 0.5 },
  { key: 'b', cx: '0%', cy: '56%', r: 220, color: '#ffbe6e', opacity: 0.4 },
  { key: 'c', cx: '85%', cy: '100%', r: 280, color: '#b79bff', opacity: 0.55 },
] as const;

/** The page's soft purple and peach background. */
export function Backdrop() {
  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.page }]}
      pointerEvents="none"
    >
      <Svg width="100%" height="100%">
        <Defs>
          {BLOBS.map(blob => (
            <RadialGradient
              key={blob.key}
              id={blob.key}
              cx={blob.cx}
              cy={blob.cy}
              r={blob.r}
              gradientUnits="userSpaceOnUse"
            >
              <Stop
                offset="0"
                stopColor={blob.color}
                stopOpacity={blob.opacity}
              />
              <Stop offset="1" stopColor={blob.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {BLOBS.map(blob => (
          <Rect
            key={blob.key}
            width="100%"
            height="100%"
            fill={`url(#${blob.key})`}
          />
        ))}
      </Svg>
    </View>
  );
}
