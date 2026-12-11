/**
 * Keeps the foot of a window (Modal) free: for the keyboard when it is up, so the box being written in stays in sight, and otherwise for
 * Android's own buttons. A Modal is its own Android window, is not resized for the keyboard and reaches under those buttons; the pages
 * themselves are handled by shared/ui/Screen. Every window wraps itself in this.
 */
import React, { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavArea } from './NavArea';

export function KeyboardRoom({ children }: { children: React.ReactNode }) {
  const [height, setHeight] = useState(0);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', e =>
      setHeight(e.endCoordinates.height),
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return (
    <View
      testID="keyboard-room"
      // Android counts the keyboard from above the phone's own bottom bar, and a window reaches under that bar.
      style={[styles.fill, { paddingBottom: height + insets.bottom }]}
    >
      {children}
      {height === 0 && <NavArea />}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
