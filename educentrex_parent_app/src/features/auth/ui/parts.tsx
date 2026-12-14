/** The pieces the sign-in pages share. */
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';

const LOGO = require('@assets/image/logo.png');

export function Logo({ width }: { width: number }) {
  return (
    <Image
      source={LOGO}
      style={{ width, height: width * 0.755 }}
      resizeMode="contain"
      accessibilityLabel="EduCentrex"
    />
  );
}

export function BrandName({ size }: { size: number }) {
  return (
    <AppText size={size} weight={800} color={colors.navy}>
      Edu
      <AppText size={size} weight={800} color={colors.orange}>
        Centrex
      </AppText>
    </AppText>
  );
}

/** A refusal or a failure, said under the box it is about. */
export function ErrorLine({ text }: { text: string }) {
  return (
    <View style={styles.error} accessibilityLiveRegion="polite">
      <Icon name="shield" size={16} color={colors.danger} />
      <AppText size={13} weight={600} color={colors.danger} style={styles.flex}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
});
