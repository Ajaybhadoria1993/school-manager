/** The class teacher writes down a leave a family told them about: from which day to which, and why. */
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, font } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { DayStepper } from '@/shared/ui/DayStepper';
import { showToast } from '@/shared/ui/toast';
import { myClassApi } from '../api';
import { LEAVE_REASONS } from '../model';
import { KeyboardRoom } from '@/shared/ui/KeyboardRoom';

export function LeaveWindow({
  student,
  studentId,
  date,
  today,
  onClose,
  onSaved,
}: {
  student: string;
  studentId: string;
  /** The day the sheet is open on: the leave starts there. */
  date: string;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [fromDate, setFromDate] = useState(date);
  const [toDate, setToDate] = useState(date);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const days =
    Math.round(
      (Date.parse(`${toDate}T00:00:00Z`) -
        Date.parse(`${fromDate}T00:00:00Z`)) /
        86_400_000,
    ) + 1;

  const save = useMutation({
    mutationFn: () =>
      myClassApi.recordLeave({
        studentId,
        fromDate,
        toDate,
        reason: reason.trim(),
      }),
    onSuccess: onSaved,
    onError: e => showToast(apiErrorMessage(e), true),
  });

  const submit = () => {
    setTried(true);
    if (reason.trim() !== '' && !save.isPending) {
      save.mutate();
    }
  };
  // The last day never goes before the first.
  const changeFrom = (next: string) => {
    setFromDate(next);
    if (toDate < next) {
      setToDate(next);
    }
  };

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardRoom>
        <View style={styles.backdrop}>
          <View style={styles.card}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.body}
            >
              <AppText size={17} weight={800} accessibilityRole="header">
                {`Leave of ${student}`}
              </AppText>
              <AppText size={12.5} color={colors.muted}>
                Write the days the child will not come and why. It is saved at
                once, and those days start as Leave.
              </AppText>
              <DayStepper
                name="From"
                date={fromDate}
                today={today}
                future
                onChange={changeFrom}
              />
              <DayStepper
                name="To"
                date={toDate}
                today={today}
                future
                min={fromDate}
                onChange={setToDate}
              />
              <AppText size={12.5} weight={700} color={colors.link}>
                {`${days} ${days === 1 ? 'day' : 'days'}`}
              </AppText>
              <TextInput
                value={reason}
                onChangeText={setReason}
                placeholder="Why will the child not come?"
                placeholderTextColor={colors.chevron}
                accessibilityLabel="Reason for the leave"
                maxLength={300}
                maxFontSizeMultiplier={1.3}
                style={styles.input}
              />
              {tried && reason.trim() === '' && (
                <AppText size={12.5} weight={600} color={colors.danger}>
                  Write why the child will not come.
                </AppText>
              )}
              <View style={styles.chips}>
                {LEAVE_REASONS.map(word => (
                  <Pressable
                    key={word}
                    onPress={() => setReason(word)}
                    accessibilityRole="button"
                    accessibilityLabel={`${word} for ${student}`}
                    style={styles.chip}
                  >
                    <AppText size={11.5} weight={600} color={colors.muted}>
                      {word}
                    </AppText>
                  </Pressable>
                ))}
              </View>
              <View style={styles.buttons}>
                <View style={styles.flex}>
                  <AppButton title="Cancel" ghost onPress={onClose} />
                </View>
                <View style={styles.flex}>
                  <AppButton
                    title="Save leave"
                    loading={save.isPending}
                    onPress={submit}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </KeyboardRoom>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(8,20,48,0.55)',
  },
  card: {
    maxHeight: '90%',
    borderRadius: 24,
    backgroundColor: colors.white,
  },
  body: { padding: 18, gap: 12 },
  input: {
    ...font(400),
    fontSize: 14,
    color: colors.ink,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  buttons: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
