/**
 * Write or change the chapters of one of the teacher's papers (docs/exams.md > Chapters of a paper), inside its opened row on My exams >
 * My papers. A teacher's go to the school admin (Requests); the admin's (or a principal who answers requests) are saved at once. Nothing
 * is shown while a change waits: it is answered first.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, authedApi } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { useSession } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { decidesRequests } from '@/features/requests/model';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { showToast } from '@/shared/ui/toast';

export interface ChaptersRef {
  paperId: string;
  classId: string;
  /** "English · Class 5". */
  name: string;
  /** The text the box starts with: the accepted chapters, else the declined ones. */
  start: string;
  /** Accepted chapters exist: the button says Change. */
  hasApproved: boolean;
  /** A change waits for the admin: no button. */
  waiting: boolean;
}

export function ChaptersEditor({ chapters }: { chapters: ChaptersRef }) {
  const client = useQueryClient();
  const decides = decidesRequests(useSession(s => s.user));
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: (body: { classId: string; text: string }) =>
      authedApi.put(ApiEndpoints.examChapters(chapters.paperId), body),
    onSuccess: () => {
      showToast(decides ? 'Chapters saved.' : 'Sent to the school admin.');
      setText(null);
      void client.invalidateQueries({ queryKey: ['page'] });
    },
    onError: e => setError(apiErrorMessage(e)),
  });

  if (chapters.waiting) {
    return (
      <AppText size={12} color={colors.muted}>
        You can change it after the admin answers.
      </AppText>
    );
  }
  if (text === null) {
    return (
      <AppButton
        title={chapters.hasApproved ? 'Change chapters' : 'Write chapters'}
        icon="pencil"
        ghost={chapters.hasApproved}
        onPress={() => {
          setError(null);
          setText(chapters.start);
        }}
      />
    );
  }
  const submit = () => {
    if (!text.trim()) {
      setError('Write the chapters');
      return;
    }
    setError(null);
    send.mutate({ classId: chapters.classId, text: text.trim() });
  };
  return (
    <View style={styles.box}>
      <AppTextInput
        label={`Chapters of ${chapters.name}`}
        value={text}
        onChangeText={setText}
        placeholder="Ch 1 to Ch 4, Poem: The Brook"
        multiline
        maxLength={500}
        error={error}
      />
      <View style={styles.buttons}>
        <View style={styles.half}>
          <AppButton
            title={decides ? 'Save' : 'Send to admin'}
            icon="check"
            loading={send.isPending}
            onPress={submit}
          />
        </View>
        <View style={styles.half}>
          <AppButton
            title="Cancel"
            ghost
            disabled={send.isPending}
            onPress={() => setText(null)}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10 },
  buttons: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
});
