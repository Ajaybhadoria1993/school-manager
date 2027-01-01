/**
 * In place of "new photo" / remove on a thing that is locked (docs/requests.md): Request opens "Send request to admin" with a reason; a request
 * that waits says so. For a child's `marks` the new ones are written there too, and saved as the admin accepts. Nothing for a thing that may be changed now.
 */
import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, font } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Pill } from '@/shared/ui/kit';
import { showToast } from '@/shared/ui/toast';
import {
  newMarksProblem,
  savedEntry,
  sendOf,
  type AskedMarks,
} from '@/features/exams/model';
import { requestsApi } from '../api';
import { NewMarks } from './NewMarks';
import type { ChangeTarget, LockState } from '../model';
import { MY_REQUESTS } from '../useChangeLock';
import { KeyboardRoom } from '@/shared/ui/KeyboardRoom';

const MIN_REASON = 3;

export function RequestWindow({
  target,
  label,
  marks,
  onClose,
}: {
  target: ChangeTarget;
  label: string;
  marks?: AskedMarks;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [entry, setEntry] = useState(() =>
    marks ? savedEntry(marks.student, marks.lines) : null,
  );
  const wrong = marks && entry ? newMarksProblem(marks, entry) : null;
  const send = useMutation({
    mutationFn: () => {
      if (!marks || !entry) {
        return requestsApi.create(target, reason.trim());
      }
      // Whose marks they are is the target's to say.
      const sent = { ...sendOf(marks.student, entry, marks.lines), studentId: undefined };
      return requestsApi.create(target, reason.trim(), sent);
    },
    onSuccess: () => {
      showToast('Request sent to the school admin.');
      void client.invalidateQueries({ queryKey: MY_REQUESTS });
      onClose();
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });
  const short = reason.trim().length < MIN_REASON;
  const submit = () => {
    setTried(true);
    if (!short && !wrong && !send.isPending) {
      send.mutate();
    }
  };
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardRoom>
        <View style={styles.backdrop}>
          <ScrollView
            style={styles.card}
            contentContainerStyle={styles.inside}
            keyboardShouldPersistTaps="handled"
          >
            <AppText size={17} weight={800} accessibilityRole="header">
              Send request to admin
            </AppText>
            <AppText size={12.5} color={colors.muted}>
              {marks
                ? 'Write the new marks. They are saved when the school admin accepts.'
                : `${label} is locked. Once the school admin accepts, you can change it once.`}
            </AppText>
            {marks && entry && (
              <NewMarks of={marks} entry={entry} onChange={setEntry} />
            )}
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="Why must it be changed?"
              placeholderTextColor={colors.chevron}
              accessibilityLabel="Reason"
              multiline
              maxLength={300}
              maxFontSizeMultiplier={1.3}
              style={styles.input}
            />
            {tried && (wrong || short) && (
              <AppText size={12.5} weight={600} color={colors.danger}>
                {wrong ?? 'Write the reason.'}
              </AppText>
            )}
            <View style={styles.buttons}>
              <View style={styles.flex}>
                <AppButton title="Cancel" ghost onPress={onClose} />
              </View>
              <View style={styles.flex}>
                <AppButton
                  title="Send request"
                  loading={send.isPending}
                  onPress={submit}
                />
              </View>
            </View>
          </ScrollView>
        </View>
      </KeyboardRoom>
    </Modal>
  );
}

export function LockedActions({
  state,
  target,
  label,
  marks,
}: {
  state: LockState;
  target: ChangeTarget;
  label: string;
  marks?: AskedMarks;
}) {
  const [asking, setAsking] = useState(false);
  if (state === 'free' || state === 'allowed') {
    return null;
  }
  if (state === 'asked') {
    return <Pill text="Request sent" tone="amber" />;
  }
  return (
    <View style={styles.locked}>
      {state === 'declined' && <Pill text="Declined" tone="red" />}
      <AppButton
        title="Request to change"
        icon="lock"
        ghost
        accessibilityLabel={`Request to change ${label}`}
        onPress={() => setAsking(true)}
      />
      {asking && (
        <RequestWindow
          target={target}
          label={label}
          marks={marks}
          onClose={() => setAsking(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(8,20,48,0.55)',
  },
  // As tall as what it holds, and scrolled when the keyboard leaves less room.
  card: {
    flexGrow: 0,
    flexShrink: 1,
    borderRadius: 24,
    backgroundColor: colors.white,
  },
  inside: { padding: 18, gap: 12 },
  input: {
    ...font(400),
    fontSize: 14,
    color: colors.ink,
    minHeight: 80,
    textAlignVertical: 'top',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  buttons: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  locked: { gap: 6 },
});
