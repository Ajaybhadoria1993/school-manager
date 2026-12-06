import React from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { Gradient } from '@/shared/ui/Gradient';
import { BrandName, Logo } from './Brand';

export function SplashScreen() {
  return (
    <View style={styles.page}>
      <StatusBar barStyle="light-content" />
      <Gradient kind="header" />
      <Logo size={104} />
      <BrandName size={36} />
      <AppText color={colors.onHeader}>Your school, in your pocket</AppText>
      <ActivityIndicator color={colors.white} style={styles.wait} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  wait: { marginTop: 12 },
});
