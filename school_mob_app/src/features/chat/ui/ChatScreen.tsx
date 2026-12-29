/** Chat: everyone of the school, the conversations first. */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { colors } from '@/core/theme/theme';
import { ago, initialsOf } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { Avatar } from '@/features/students/ui/Avatar';
import { AppText } from '@/shared/ui/AppText';
import { SearchBox, Segments } from '@/shared/ui/filters';
import { ListRow } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { chatApi } from '../api';
import {
  CHAT_GROUPS,
  inGroup,
  personLine,
  type ChatGroup,
  type ChatPerson,
} from '../model';

function Right({ person }: { person: ChatPerson }) {
  return (
    <View style={styles.right}>
      {person.lastAt ? (
        <AppText size={11} color={colors.muted}>
          {ago(person.lastAt)}
        </AppText>
      ) : null}
      {person.unread > 0 && (
        <View style={styles.badge}>
          <AppText size={11} weight={800} color={colors.white}>
            {person.unread}
          </AppText>
        </View>
      )}
    </View>
  );
}

export function ChatScreen({
  onBack,
  tab,
}: {
  onBack?: () => void;
  tab?: boolean;
}) {
  const navigation = useRootNavigation();
  const [group, setGroup] = useState<ChatGroup>('all');
  const [find, setFind] = useState('');
  const query = useQuery({
    queryKey: queryKeys.chatPeople,
    queryFn: chatApi.people,
  });
  const words = find.trim().toLowerCase();
  const shown = (query.data ?? []).filter(
    p =>
      inGroup(p.role, group) &&
      (!words ||
        p.name.toLowerCase().includes(words) ||
        p.roleLabel.toLowerCase().includes(words)),
  );

  return (
    <PageScreen
      title="Chat"
      sub="People of your school"
      onBack={onBack}
      tab={tab}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      <TopOn value={group} />
      <Segments items={CHAT_GROUPS} value={group} onChange={setGroup} />
      <SearchBox value={find} onChange={setFind} placeholder="Search people" />
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : !query.data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : shown.length === 0 ? (
        <EmptyCard
          icon="chat"
          text={words ? 'Nobody matches.' : 'Nobody here has a login yet.'}
        />
      ) : (
        shown.map(person => (
          <ListRow
            key={person.userId}
            lead={<Avatar text={initialsOf(person.name)} />}
            title={person.name}
            sub={personLine(person)}
            hot={person.unread > 0}
            right={<Right person={person} />}
            onPress={() =>
              person.canChat
                ? navigation.navigate('ChatThread', {
                    userId: person.userId,
                    name: person.name,
                  })
                : showToast(
                    person.note === 'No login yet'
                      ? `${person.name} has no login yet.`
                      : `${person.name}'s login is not active yet.`,
                    true,
                  )
            }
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
    backgroundColor: '#2563eb',
  },
});
