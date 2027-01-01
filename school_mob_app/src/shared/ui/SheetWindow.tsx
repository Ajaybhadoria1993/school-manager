import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { KeyboardRoom, useKeyboardHeight } from '@/shared/ui/KeyboardRoom';

/**
 * A window from the bottom that scrolls however long its words are. `footer` (its Save and Cancel) stays in sight under what scrolls. While the
 * keyboard is up the window may take all the room above it, below the phone's top bar (2026-12-31, the owner: writing must not be hard).
 */
export function SheetWindow({
  title,
  sub,
  beside,
  onClose,
  footer,
  children,
}: {
  title: string;
  sub?: string;
  /** Under the title (the tags of the student the window is about). */
  beside?: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const typing = useKeyboardHeight() > 0;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardRoom>
        <Pressable
          style={[styles.scrim, { minHeight: insets.top + 8 }]}
          onPress={onClose}
        />
        <View style={[styles.sheet, typing && styles.typing]}>
          <View style={styles.head}>
            <View style={styles.words}>
              <AppText size={16} weight={700}>
                {title}
              </AppText>
              {!!sub && (
                <AppText size={12} color={colors.muted}>
                  {sub}
                </AppText>
              )}
              {beside}
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={8}
              style={styles.close}
            >
              <Icon name="close" size={16} color={colors.navy} stroke={2.2} />
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
          {footer}
        </View>
      </KeyboardRoom>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: {
    maxHeight: '85%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 12,
  },
  typing: { maxHeight: '100%', flexShrink: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  words: { flex: 1 },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f1f5f9',
  },
  body: { gap: 12, paddingBottom: 12 },
});
