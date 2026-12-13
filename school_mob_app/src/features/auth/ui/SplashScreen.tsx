import React from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { BrandLoader } from '@/shared/ui/BrandLoader';
import { Gradient } from '@/shared/ui/Gradient';
import { BrandName } from './Brand';

export function SplashScreen() {
  return (
    <View style={styles.page}>
      <StatusBar barStyle="light-content" />
      <Gradient kind="header" />
      <BrandLoader />
      <BrandName size={36} />
      <AppText color={colors.onHeader}>Your school, in your pocket</AppText>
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
});
