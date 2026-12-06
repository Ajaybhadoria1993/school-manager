/** One conversation: the messages, oldest first, and the box to write in. */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { colors, font, glass } from '@/core/theme/theme';
import { chatDay, chatTime } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { chatApi } from '../api';
import { CHAT_TEXT_MAX, type ChatMessage } from '../model';

function Bubble({ message, mine }: { message: ChatMessage; mine: boolean }) {
  return (
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
      <AppText size={14} color={mine ? colors.white : colors.ink} selectable>
        {message.text}
      </AppText>
      <AppText
        size={10.5}
        color={mine ? colors.onHeader : colors.muted}
        style={styles.time}
      >
        {chatTime(message.createdAt)}
        {mine && message.readAt ? ' · Seen' : ''}
      </AppText>
    </View>
  );
}

export function ChatThreadScreen({
  userId,
  name,
  onBack,
}: {
  userId: string;
  name: string;
  onBack: () => void;
}) {
  const me = useUser().id;
  const client = useQueryClient();
  const [text, setText] = useState('');
  const query = useInfiniteQuery({
    queryKey: queryKeys.chatThread(userId),
    queryFn: ({ pageParam }) => chatApi.messages(userId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => (last.hasMore ? last.items[0]?.id : undefined),
  });
  // The pages come newest first; each page is oldest first.
  const messages = (query.data?.pages ?? [])
    .slice()
    .reverse()
    .flatMap(page => page.items);
  const last = messages.at(-1);

  const send = useMutation({
    mutationFn: (body: string) => chatApi.send(userId, body),
    onSuccess: () => {
      setText('');
      void client.invalidateQueries({ queryKey: queryKeys.chatThread(userId) });
      void client.invalidateQueries({ queryKey: queryKeys.chatPeople });
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });
  const read = useMutation({
    mutationFn: () => chatApi.read(userId),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: queryKeys.chatPeople }),
  });

  // What they wrote is read once it is on the screen.
  const unread = messages.filter(m => m.fromId !== me && !m.readAt).length;
  const told = useRef(0);
  useEffect(() => {
    if (unread > 0 && told.current !== unread) {
      told.current = unread;
      read.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread]);

  const submit = () => {
    const body = text.trim();
    if (body && !send.isPending) {
      send.mutate(body);
    }
  };

  let day = '';
  return (
    <PageScreen
      title={name}
      onBack={onBack}
      endKey={last?.id ?? (query.isSuccess ? 'empty' : undefined)}
      footer={
        <View style={styles.compose}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Write a message"
            placeholderTextColor={colors.chevron}
            accessibilityLabel="Message"
            multiline
            maxLength={CHAT_TEXT_MAX}
            maxFontSizeMultiplier={1.3}
            style={styles.input}
          />
          <Pressable
            onPress={submit}
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: send.isPending }}
            style={({ pressed }) => [styles.send, pressed && styles.pressed]}
          >
            <Icon name="send" size={20} color={colors.white} />
          </Pressable>
        </View>
      }
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : query.isError && messages.length === 0 ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          {query.hasNextPage && (
            <AppButton
              title="Earlier messages"
              ghost
              loading={query.isFetchingNextPage}
              onPress={() => void query.fetchNextPage()}
            />
          )}
          {messages.length === 0 ? (
            <EmptyCard icon="chat" text="No messages yet. Say hello." />
          ) : (
            // Messages are not cards: leave the header's edge clear.
            <View style={styles.top} />
          )}
          {messages.map(message => {
            const heading = chatDay(message.createdAt);
            const first = heading !== day;
            day = heading;
            return (
              <React.Fragment key={message.id}>
                {first && (
                  <AppText
                    size={11.5}
                    weight={700}
                    color={colors.muted}
                    style={styles.day}
                  >
                    {heading}
                  </AppText>
                )}
                <Bubble message={message} mine={message.fromId === me} />
              </React.Fragment>
            );
          })}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  bubble: {
    maxWidth: '82%',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 18,
    gap: 2,
  },
  mine: {
    alignSelf: 'flex-end',
    backgroundColor: '#1d4ed8',
    borderBottomRightRadius: 6,
  },
  theirs: {
    ...glass,
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 6,
  },
  time: { alignSelf: 'flex-end' },
  day: { alignSelf: 'center', paddingVertical: 4 },
  top: { height: 30 },
  compose: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: colors.page,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    ...font(400),
    fontSize: 14,
    color: colors.ink,
    maxHeight: 110,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563eb',
  },
  pressed: { opacity: 0.8 },
});
