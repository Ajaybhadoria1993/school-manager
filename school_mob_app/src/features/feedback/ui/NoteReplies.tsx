/**
 * The answers under a note, oldest first, and Reply (2026-12-30, the owner: the class teacher answers what the school wrote, and the school hears
 * it on the bell). Under each note on a child's feedback page and in the Feedback Inbox; the website's FeedbackReplies does the same.
 */
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, font } from '@/core/theme/theme';
import { stamp } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { showToast } from '@/shared/ui/toast';
import { feedbackApi } from '../api';
import { feedbackBy, type FeedbackReply } from '../model';

export function NoteReplies({
  noteId,
  replies = [],
  sharedWith = [],
  canReply = true,
}: {
  noteId: string;
  replies?: FeedbackReply[];
  sharedWith?: string[];
  /** A staff member given the Inbox only reads it. */
  canReply?: boolean;
}) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: (words: string) => feedbackApi.reply(noteId, words),
    onSuccess: () => {
      showToast('Reply saved');
      setText('');
      setOpen(false);
      // The child's page and the Inbox read the note again.
      void client.invalidateQueries({ queryKey: ['classroom', 'feedback'] });
    },
    onError: e => setError(apiErrorMessage(e)),
  });

  return (
    <View style={styles.wrap}>
      {sharedWith.length > 0 ? (
        <AppText size={11.5} color={colors.muted}>
          {`Also sent to ${sharedWith.join(', ')}`}
        </AppText>
      ) : null}
      {replies.length > 0 ? (
        <View style={styles.thread}>
          {replies.map(r => (
            <View key={r.id} style={styles.reply}>
              <AppText size={13.5}>{r.text}</AppText>
              <AppText size={11.5} color={colors.muted}>
                {`${feedbackBy(r.author)} · ${stamp(r.createdAt)}`}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
      {!canReply ? null : open ? (
        <View style={styles.wrap}>
          <TextInput
            value={text}
            onChangeText={words => {
              setText(words);
              setError(null);
            }}
            placeholder="Write a reply"
            placeholderTextColor={colors.chevron}
            accessibilityLabel="Reply"
            multiline
            autoFocus
            maxLength={1000}
            maxFontSizeMultiplier={1.3}
            style={styles.input}
          />
          {error ? (
            <AppText size={12} weight={600} color={colors.danger}>
              {error}
            </AppText>
          ) : null}
          <View style={styles.row}>
            <View style={styles.flex}>
              <AppButton title="Cancel" ghost onPress={() => setOpen(false)} />
            </View>
            <View style={styles.flex}>
              <AppButton
                title="Save reply"
                loading={send.isPending}
                onPress={() => {
                  const words = text.trim();
                  if (!words) {
                    setError('Write the reply');
                    return;
                  }
                  send.mutate(words);
                }}
              />
            </View>
          </View>
        </View>
      ) : (
        <AppButton
          title="Reply"
          icon="chat"
          ghost
          onPress={() => setOpen(true)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  thread: {
    gap: 8,
    borderLeftWidth: 2,
    borderLeftColor: colors.border,
    paddingLeft: 10,
  },
  reply: { gap: 2 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  input: {
    ...font(400),
    fontSize: 14,
    color: colors.ink,
    minHeight: 70,
    textAlignVertical: 'top',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
});
