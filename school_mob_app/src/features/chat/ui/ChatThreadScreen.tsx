/** One conversation: the messages, oldest first, and the box to write in, or why it can only be read now. */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { colors, font, glass, layout } from '@/core/theme/theme';
import { useAppInFront } from '@/core/utils/appInFront';
import { chatDay, chatTime } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { hideBanner } from '@/shared/ui/banner';
import { Icon } from '@/shared/ui/Icon';
import { GlassButton, PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { chatApi } from '../api';
import { CHAT_TEXT_MAX, type ChatMessage, type ChatPerson } from '../model';
import { ChatSafety, type SafetyWindow } from './ChatSafety';
import { ChatTerms } from './ChatTerms';

function Bubble({
  message,
  mine,
  onMore,
}: {
  message: ChatMessage;
  mine: boolean;
  /** Report or hide it: for a message of theirs. */
  onMore: () => void;
}) {
  const ink = mine ? colors.white : message.gone ? colors.muted : colors.ink;
  return (
    <View style={[styles.line, mine && styles.lineMine]}>
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
        <AppText size={14} color={ink} selectable>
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
      {!mine && message.gone !== 'removed' && (
        <Pressable
          onPress={onMore}
          accessibilityRole="button"
          accessibilityLabel="Report or hide this message"
          hitSlop={8}
          style={({ pressed }) => [styles.more, pressed && styles.pressed]}
        >
          <Icon name="more" size={18} color={colors.muted} />
        </Pressable>
      )}
    </View>
  );
}

interface ThreadProps {
  userId: string;
  name: string;
  onBack: () => void;
}

export function ChatThreadScreen(props: ThreadProps) {
  return (
    <ChatTerms onBack={props.onBack}>
      <Thread {...props} />
    </ChatTerms>
  );
}

function Thread({ userId, name, onBack }: ThreadProps) {
  const me = useUser().id;
  const client = useQueryClient();
  const [text, setText] = useState('');
  const [window, setWindow] = useState<SafetyWindow | null>(null);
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
  // What the list already says of them is shown until the server has answered.
  const person = useQuery({
    queryKey: queryKeys.chatPerson(userId),
    queryFn: () => chatApi.person(userId),
    placeholderData: () =>
      client
        .getQueryData<ChatPerson[]>(queryKeys.chatPeople)
        ?.find(p => p.userId === userId),
  }).data;

  const send = useMutation({
    mutationFn: (body: string) => chatApi.send(userId, body),
    onSuccess: () => {
      setText('');
      void client.invalidateQueries({ queryKey: queryKeys.chatThread(userId) });
      void client.invalidateQueries({ queryKey: queryKeys.chatPeople });
    },
    onError: e => {
      showToast(apiErrorMessage(e), true);
      // Perhaps they may not be written to any more (the class teacher changed a moment ago): the list says so too.
      void client.invalidateQueries({ queryKey: queryKeys.chat });
    },
  });
  const read = useMutation({
    mutationFn: () => chatApi.read(userId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.chatPeople });
      void client.invalidateQueries({ queryKey: queryKeys.chatUnread });
    },
  });

  // What they wrote is read once it is on the screen, each new one too; not while the app is behind another or the phone is locked.
  const inFront = useAppInFront();
  const unreadId = messages.filter(m => m.fromId !== me && !m.readAt).at(-1)?.id;
  useEffect(() => {
    if (unreadId && inFront) {
      read.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unreadId, inFront]);

  // The card at the top that told of this conversation has done its work.
  useEffect(hideBanner, []);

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
      sub={person?.roleLabel}
      onBack={onBack}
      action={
        person && (
          <GlassButton
            icon="more"
            label="Report or block"
            onPress={() => setWindow({ about: 'person' })}
          />
        )
      }
      endKey={last?.id ?? (query.isSuccess ? 'empty' : undefined)}
      footer={
        person?.canWrite === false ? (
          <View style={styles.closed}>
            <AppText
              size={13}
              weight={600}
              color={colors.muted}
              style={styles.closedText}
            >
              {person.note ?? 'You can only read this chat now.'}
            </AppText>
          </View>
        ) : (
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
        )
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
                <Bubble
                  message={message}
                  mine={message.fromId === me}
                  onMore={() => setWindow({ about: 'message', message })}
                />
              </React.Fragment>
            );
          })}
        </>
      )}
      {person && window && (
        <ChatSafety person={person} window={window} onWindow={setWindow} />
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lineMine: { justifyContent: 'flex-end' },
  more: { padding: 6 },
  bubble: {
    maxWidth: '82%',
    flexShrink: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 18,
    gap: 2,
  },
  mine: {
    backgroundColor: '#1d4ed8',
    borderBottomRightRadius: 6,
  },
  theirs: {
    ...glass,
    borderBottomLeftRadius: 6,
  },
  time: { alignSelf: 'flex-end' },
  day: { alignSelf: 'center', paddingVertical: 4 },
  top: { height: layout.pageHeader - layout.contentTop },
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
  closed: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: colors.page,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  closedText: { textAlign: 'center' },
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
