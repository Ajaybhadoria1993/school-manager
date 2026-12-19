/** One child's feedback: write a note, and read the notes I may (my own; the class teacher reads every teacher's). */
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { colors, font } from '@/core/theme/theme';
import { stamp } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Card, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { feedbackApi } from '../api';
import { NEEDS_TEXT } from '../model';

export function StudentFeedbackScreen({
  studentId,
  name,
  onBack,
}: {
  studentId: string;
  name: string;
  onBack?: () => void;
}) {
  const client = useQueryClient();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: queryKeys.feedback(studentId),
    queryFn: () => feedbackApi.list(studentId),
  });
  const save = useMutation({
    mutationFn: (words: string) => feedbackApi.add(studentId, words),
    onSuccess: () => {
      showToast('Feedback saved.');
      setText('');
      void client.invalidateQueries({
        queryKey: queryKeys.feedback(studentId),
      });
    },
    onError: e => setError(apiErrorMessage(e)),
  });

  return (
    <PageScreen
      title={name}
      sub="Feedback"
      onBack={onBack}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      <Card style={styles.write}>
        <TextInput
          value={text}
          onChangeText={words => {
            setText(words);
            setError(null);
          }}
          placeholder={`Write feedback about ${name}`}
          placeholderTextColor={colors.chevron}
          accessibilityLabel="Feedback"
          multiline
          maxLength={1000}
          maxFontSizeMultiplier={1.3}
          style={styles.input}
        />
        {error ? (
          <AppText size={12} weight={600} color={colors.danger}>
            {error}
          </AppText>
        ) : null}
        <AppButton
          title="Save feedback"
          loading={save.isPending}
          onPress={() => {
            const words = text.trim();
            if (!words) {
              setError(NEEDS_TEXT);
              return;
            }
            save.mutate(words);
          }}
        />
      </Card>

      {query.isPending ? (
        <Skeleton />
      ) : !query.data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <SectionTitle
            title={query.data.canSeeAll ? 'All feedback' : 'Your feedback'}
          />
          {query.data.items.length === 0 ? (
            <EmptyCard icon="chat" text="No feedback yet." />
          ) : (
            query.data.items.map(note => (
              <Card key={note.id} style={styles.note}>
                <AppText size={14}>{note.text}</AppText>
                <View>
                  <AppText size={11.5} color={colors.muted}>
                    {`${note.author.name} · ${stamp(note.createdAt)}`}
                  </AppText>
                </View>
              </Card>
            ))
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  write: { gap: 10 },
  input: {
    ...font(400),
    fontSize: 14,
    color: colors.ink,
    minHeight: 96,
    textAlignVertical: 'top',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  note: { gap: 6 },
});
