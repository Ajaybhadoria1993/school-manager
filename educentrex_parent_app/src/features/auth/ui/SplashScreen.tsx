import React from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { BrandLoader } from '@/shared/ui/BrandLoader';
import { BrandName } from './parts';

export function SplashScreen() {
  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" />
      <BrandLoader />
      <BrandName size={32} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    backgroundColor: colors.white,
  },
});
