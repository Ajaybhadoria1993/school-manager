import React from 'react';
import { Text, type TextProps } from 'react-native';
import { colors, font, type FontWeight } from '@/core/theme/theme';

interface Props extends TextProps {
  size?: number;
  weight?: FontWeight;
  color?: string;
}

/** All text of the app: Outfit, and big phone font settings are capped so cards do not break. */
export function AppText({
  size = 14,
  weight = 400,
  color = colors.ink,
  style,
  ...rest
}: Props) {
  return (
    <Text
      maxFontSizeMultiplier={1.3}
      {...rest}
      style={[
        font(weight),
        { fontSize: size, color, includeFontPadding: false },
        style,
      ]}
    />
  );
}
