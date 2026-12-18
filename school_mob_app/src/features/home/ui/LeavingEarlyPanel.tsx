/** Asked when the QR is scanned on the way out before school ends (2026-12-18): a half day, or why else. */
import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, font, tones } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import type { LeavingEarly } from '../api';
import { TOLD_LABEL, TOLD_MESSAGE } from './HalfDayWindow';
import { Tick } from './PresentWindows';

export function LeavingEarlyPanel({
  question,
  busy,
  onSubmit,
  onBack,
}: {
  question: string;
  busy: boolean;
  onSubmit: (early: LeavingEarly) => void;
  onBack: () => void;
}) {
  const [halfDay, setHalfDay] = useState<boolean | null>(null);
  const [reason, setReason] = useState('');
  const [told, setTold] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    if (halfDay && !told) {
      setError(TOLD_MESSAGE);
    } else if (!halfDay && !reason.trim()) {
      setError('Write why you are leaving early');
    } else {
      setError(null);
      onSubmit({
        halfDay: !!halfDay,
        reason: reason.trim(),
        told: !!halfDay && told,
      });
    }
  };
  return (
    <>
      <AppText size={16} weight={800} style={styles.center}>
        {question}
      </AppText>
      <View style={styles.choices}>
        {(
          [
            ['Half day', true],
            ['Other reason', false],
          ] as const
        ).map(([word, value]) => {
          const on = halfDay === value;
          return (
            <Pressable
              key={word}
              onPress={() => {
                setHalfDay(value);
                setError(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={word}
              accessibilityState={{ selected: on }}
              style={[styles.choice, on && styles.choiceOn]}
            >
              <AppText
                size={13}
                weight={700}
                color={on ? tones.blue[0] : colors.muted}
              >
                {word}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={reason}
        onChangeText={text => {
          setReason(text);
          setError(null);
        }}
        placeholder={halfDay ? 'Reason (optional)' : 'Why are you leaving?'}
        placeholderTextColor={colors.chevron}
        accessibilityLabel="Why are you leaving early?"
        maxLength={300}
        multiline
        maxFontSizeMultiplier={1.3}
        style={styles.input}
      />
      {halfDay ? (
        <Tick on={told} onChange={setTold} label={TOLD_LABEL} />
      ) : null}
      {error ? (
        <AppText size={12} weight={600} color={colors.danger}>
          {error}
        </AppText>
      ) : null}
      <AppButton title="Submit" loading={busy} onPress={submit} />
      <AppButton title="Back" ghost onPress={onBack} />
    </>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  choices: { flexDirection: 'row', gap: 10 },
  choice: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  choiceOn: {
    backgroundColor: tones.blue[1],
    borderColor: tones.blue[0],
  },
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
});
