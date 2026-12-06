import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, shadows } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';

export function Logo({ size }: { size: number }) {
  return (
    <View
      style={[
        styles.logo,
        { width: size, height: size, borderRadius: size / 3.4 },
      ]}
    >
      <Icon name="school" size={size / 1.9} color={colors.link} />
    </View>
  );
}

export function BrandName({ size }: { size: number }) {
  return (
    <AppText size={size} weight={800} color={colors.white}>
      Edu
      <AppText size={size} weight={800} color={colors.orange}>
        Shiksha
      </AppText>
    </AppText>
  );
}

const styles = StyleSheet.create({
  logo: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    ...shadows.logo,
  },
});
