/** A half day from their own login (2026-12-18): why, and a tick that the management team has been told. */
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { colors, font } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Tick, Window } from './PresentWindows';

export const TOLD_LABEL = 'I have told the management team';
export const TOLD_MESSAGE = 'Tick that you have told the management team';

export function HalfDayWindow({
  busy,
  problem,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  /** The server's refusal. */
  problem: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [told, setTold] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    if (!reason.trim()) {
      setError('Write why you are taking a half day');
    } else if (!told) {
      setError(TOLD_MESSAGE);
    } else {
      setError(null);
      onConfirm(reason.trim());
    }
  };
  return (
    <Window title="Half day today" onClose={onClose}>
      <TextInput
        value={reason}
        onChangeText={text => {
          setReason(text);
          setError(null);
        }}
        placeholder="Reason"
        placeholderTextColor={colors.chevron}
        accessibilityLabel="Why are you taking a half day?"
        maxLength={300}
        multiline
        maxFontSizeMultiplier={1.3}
        style={styles.input}
      />
      <Tick on={told} onChange={setTold} label={TOLD_LABEL} />
      {error || problem ? (
        <AppText size={12} weight={600} color={colors.danger}>
          {error ?? problem}
        </AppText>
      ) : null}
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <AppButton title="Cancel" ghost onPress={onClose} />
        </View>
        <View style={styles.flex}>
          <AppButton title="Submit half day" loading={busy} onPress={submit} />
        </View>
      </View>
    </Window>
  );
}

const styles = StyleSheet.create({
  input: {
    ...font(400),
    fontSize: 14,
    color: colors.ink,
    minHeight: 64,
    textAlignVertical: 'top',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  buttons: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
