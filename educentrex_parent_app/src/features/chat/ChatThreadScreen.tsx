/** One conversation: the messages, oldest first, and the box to write in, or why it can only be read now. */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSession } from '@/core/session/sessionStore';
import { colors, font, glass, layout } from '@/core/theme/theme';
import { useAppInFront } from '@/core/utils/appInFront';
import { chatDay, chatTime } from '@/core/utils/dates';
import { useRootNavigation, useRootRoute } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { hideBanner } from '@/shared/ui/banner';
import { Icon } from '@/shared/ui/Icon';
import { GlassButton, PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import {
  useChatPerson,
  useChatThread,
  useReadChat,
  useSendChat,
} from './api';
import { ChatSafety, type SafetyWindow } from './ChatSafety';
import { ChatTerms } from './ChatTerms';
import { CHAT_TEXT_MAX, type ChatMessage } from './model';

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

export function ChatThreadScreen() {
  const navigation = useRootNavigation();
  return (
    <ChatTerms onBack={() => navigation.goBack()}>
      <Thread />
    </ChatTerms>
  );
}

function Thread() {
  const navigation = useRootNavigation();
  const { userId, name } = useRootRoute<'ChatThread'>().params;
  const me = useSession(s => s.user?.id);
  const [text, setText] = useState('');
  const [window, setWindow] = useState<SafetyWindow | null>(null);
  const person = useChatPerson(userId);
  const query = useChatThread(userId);
  const send = useSendChat(userId, () => setText(''));
  const read = useReadChat(userId);

  // The pages come newest first; each page is oldest first.
  const messages = (query.data?.pages ?? [])
    .slice()
    .reverse()
    .flatMap(page => page.items);
  const last = messages.at(-1);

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
      onBack={() => navigation.goBack()}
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
    backgroundColor: colors.link,
    borderBottomRightRadius: 6,
  },
  theirs: {
    ...glass,
    borderBottomLeftRadius: 6,
  },
  time: { alignSelf: 'flex-end' },
  day: { alignSelf: 'center', paddingVertical: 4 },
  top: { height: layout.pageHeader - layout.contentTop },
  closed: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: colors.page,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  closedText: { textAlign: 'center' },
  compose: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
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
    backgroundColor: colors.link,
  },
  pressed: { opacity: 0.8 },
});
