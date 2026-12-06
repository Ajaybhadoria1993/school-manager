/** One line at the foot of the screen that says what happened. */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { colors } from '@/core/theme/theme';
import { AppText } from './AppText';
import { BAR_SPACE } from './Screen';

interface Toast {
  id: number;
  text: string;
  bad: boolean;
}

const useToastStore = create<{ toast: Toast | null }>(() => ({ toast: null }));

let next = 0;

export function showToast(text: string, bad = false): void {
  useToastStore.setState({ toast: { id: ++next, text, bad } });
}

export function ToastHost() {
  const toast = useToastStore(s => s.toast);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(
      () => useToastStore.setState({ toast: null }),
      3500,
    );
    return () => clearTimeout(timer);
  }, [toast]);
  if (!toast) {
    return null;
  }
  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[
        styles.toast,
        toast.bad && styles.bad,
        { bottom: insets.bottom + BAR_SPACE + 6 },
      ]}
    >
      <AppText weight={600} color={colors.white}>
        {toast.text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.navy,
  },
  bad: { backgroundColor: colors.danger },
});
