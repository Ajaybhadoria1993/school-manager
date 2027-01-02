/** Chat: whom this parent may write to (the class teacher, the reception, the accounts), the conversations first. */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { ago } from '@/core/utils/dates';
import { NotificationsOff } from '@/features/notifications/NotificationsOff';
import { useRootNavigation } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { IconTile, ListRow } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { SearchBox } from '@/shared/ui/SearchBox';
import { Segments } from '@/shared/ui/Segments';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { useChatPeople } from './api';
import { ChatTerms } from './ChatTerms';
import {
  CHAT_GROUPS,
  inGroup,
  personLines,
  type ChatGroup,
  type ChatPerson,
} from './model';

function Right({ person }: { person: ChatPerson }) {
  return (
    <View style={styles.right}>
      {person.lastAt ? (
        <AppText size={11} color={colors.muted}>
          {ago(person.lastAt)}
        </AppText>
      ) : null}
      {person.unread > 0 ? (
        <View style={styles.badge}>
          <AppText size={11} weight={800} color={colors.white}>
            {person.unread > 99 ? '99+' : person.unread}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

export function ChatScreen() {
  const navigation = useRootNavigation();
  return (
    <ChatTerms onBack={() => navigation.goBack()}>
      <People />
    </ChatTerms>
  );
}

function People() {
  const navigation = useRootNavigation();
  const [group, setGroup] = useState<ChatGroup>('all');
  const [find, setFind] = useState('');
  const query = useChatPeople();
  const words = find.trim().toLowerCase();
  const listed = (query.data ?? []).filter(p => inGroup(p.role, group));
  const shown = listed.filter(
    p =>
      !words ||
      p.name.toLowerCase().includes(words) ||
      p.roleLabel.toLowerCase().includes(words),
  );

  const open = (person: ChatPerson) =>
    person.canChat
      ? navigation.navigate('ChatThread', {
          userId: person.userId,
          name: person.name,
        })
      : showToast(`${person.name} is not on chat yet.`, true);

  return (
    <PageScreen
      title="Chat"
      sub="Class teacher and school office"
      onBack={() => navigation.goBack()}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      <Segments items={CHAT_GROUPS} active={group} onSelect={setGroup} />
      <SearchBox
        value={find}
        onChange={setFind}
        placeholder="Search by name"
      />
      <NotificationsOff />
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !query.data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : shown.length === 0 ? (
        <EmptyCard
          icon="chat"
          text={
            words
              ? 'Nobody found.'
              : CHAT_GROUPS.find(g => g.key === group)!.none
          }
        />
      ) : (
        shown.map(person => (
          <ListRow
            key={person.userId}
            lead={
              <IconTile
                icon="user"
                tone={
                  !person.canChat
                    ? 'grey'
                    : person.role === 'teacher'
                    ? 'brand'
                    : 'sky'
                }
              />
            }
            title={person.name}
            sub={personLines(person)}
            hot={person.unread > 0}
            right={<Right person={person} />}
            onPress={() => open(person)}
          />
        ))
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  right: { alignItems: 'flex-end', gap: 4 },
  badge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.link,
  },
});
