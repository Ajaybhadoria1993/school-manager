/**
 * One child's feedback: write a note, and read the notes I may (my own and the school's sent to me; the class teacher reads every one), each with
 * its replies and a Reply (2026-12-30). The school (admin, principal) writes here too: it goes to the class teacher, and to the subject teachers
 * picked under "Also send to".
 */
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { colors, font } from '@/core/theme/theme';
import { stamp } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { ChipsField } from '@/shared/ui/forms';
import { useSession } from '@/core/session/sessionStore';
import { FULL_ACCESS_ROLES } from '@/core/utils/permissions';
import { NoteReplies } from './NoteReplies';
import { Card, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { feedbackApi } from '../api';
import { feedbackBy, NEEDS_TEXT, sentTo } from '../model';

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
  const role = useSession(s => s.user?.role);
  const bySchool = !!role && FULL_ACCESS_ROLES.includes(role);
  // The school's note: whom it goes to (the class teacher), and the subject teachers it may also go to.
  const crew = useQuery({
    queryKey: ['classroom', 'feedback', 'teachers', studentId],
    queryFn: () => feedbackApi.teachers(studentId),
    enabled: bySchool,
  });
  const [also, setAlso] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: queryKeys.feedback(studentId),
    queryFn: () => feedbackApi.list(studentId),
  });
  const save = useMutation({
    mutationFn: (words: string) => feedbackApi.add(studentId, words, also),
    onSuccess: saved => {
      // The school's note says whom it reached (2026-12-30).
      showToast(
        saved.classTeachers
          ? sentTo(saved.classTeachers, saved.sharedWith ?? [])
          : 'Feedback saved.',
      );
      setText('');
      setAlso([]);
      void client.invalidateQueries({
        queryKey: queryKeys.feedback(studentId),
      });
      void client.invalidateQueries({ queryKey: queryKeys.feedbackInbox });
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
        {bySchool && crew.data ? (
          <>
            <AppText size={12.5} color={colors.muted}>
              {crew.data.classTeacher
                ? `Goes to ${crew.data.classTeacher.name} (class teacher).`
                : 'This class has no class teacher yet.'}
            </AppText>
            {crew.data.teachers.length > 0 ? (
              <ChipsField
                label="Also send to"
                options={crew.data.teachers.map(t => ({
                  id: t.id,
                  label: t.subjects.length
                    ? `${t.name} (${t.subjects.join(', ')})`
                    : t.name,
                }))}
                values={also}
                onChange={setAlso}
              />
            ) : null}
          </>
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
                    {`${feedbackBy(note.author)} · ${stamp(note.createdAt)}`}
                  </AppText>
                </View>
                <NoteReplies
                  noteId={note.id}
                  replies={note.replies}
                  sharedWith={note.sharedWith}
                />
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
