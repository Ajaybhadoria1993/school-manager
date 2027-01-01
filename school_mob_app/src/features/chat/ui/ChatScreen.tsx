/**
 * Chat: everyone of the school, the conversations first. Whoever may write to parents also has the students; a search under All finds them too.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { colors } from '@/core/theme/theme';
import { ago, initialsOf } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { Avatar } from '@/features/students/ui/Avatar';
import { AppText } from '@/shared/ui/AppText';
import { SearchBox, Segments, useSettled } from '@/shared/ui/filters';
import { IconTile, ListRow, SectionTitle } from '@/shared/ui/kit';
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
import { useChatReports } from '../safety';
import { ChatStudents, useChatStudents } from './ChatStudents';
import { ChatTerms } from './ChatTerms';
import { NotificationsOff } from './NotificationsOff';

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

/** What was reported, for the admin and the principal: there once there is something. */
function Reports() {
  const navigation = useRootNavigation();
  const reports = useChatReports().data ?? [];
  const waiting = reports.filter(r => !r.doneAt).length;
  return reports.length > 0 ? (
    <ListRow
      lead={<IconTile icon="flag" tone={waiting > 0 ? 'red' : 'grey'} />}
      title="Reports"
      sub={waiting > 0 ? `${waiting} to look at` : 'All looked at'}
      hot={waiting > 0}
      onPress={() => navigation.navigate('ChatReports')}
    />
  ) : null;
}

interface ChatProps {
  onBack?: () => void;
  tab?: boolean;
}

export function ChatScreen(props: ChatProps) {
  return (
    <ChatTerms {...props}>
      <People {...props} />
    </ChatTerms>
  );
}

function People({ onBack, tab }: ChatProps) {
  const navigation = useRootNavigation();
  const [picked, setGroup] = useState<ChatGroup>('all');
  const [find, setFind] = useState('');
  const asked = useSettled(find).trim();
  const query = useQuery({
    queryKey: queryKeys.chatPeople,
    queryFn: chatApi.people,
  });
  const students = useChatStudents(asked);
  const hasStudents = students.data?.pages[0]?.allowed ?? false;
  const group = picked === 'students' && !hasStudents ? 'all' : picked;
  const words = find.trim().toLowerCase();
  const shown = (query.data ?? []).filter(
    p =>
      inGroup(p.role, group) &&
      (!words ||
        p.name.toLowerCase().includes(words) ||
        p.roleLabel.toLowerCase().includes(words)),
  );
  // Under All the students come in with a search; the list of all of them is its own tab.
  const searchesStudents = group === 'all' && hasStudents && !!words;
  const looking = asked !== find.trim() || students.isPlaceholderData;
  const total = students.data?.pages[0]?.total ?? 0;
  const studentsFound = searchesStudents && !looking && total > 0;

  return (
    <PageScreen
      title="Chat"
      sub="People of your school"
      onBack={onBack}
      tab={tab}
      refreshing={query.isRefetching}
      onRefresh={() => {
        void query.refetch();
        void students.refetch();
      }}
      onEndReached={() => {
        if (
          (group === 'students' || studentsFound) &&
          students.hasNextPage &&
          !students.isFetching &&
          !students.isError
        ) {
          void students.fetchNextPage({ cancelRefetch: false });
        }
      }}
    >
      <TopOn value={group} />
      <Segments
        items={CHAT_GROUPS.filter(g => g.key !== 'students' || hasStudents)}
        value={group}
        onChange={setGroup}
      />
      <SearchBox value={find} onChange={setFind} placeholder="Search people" />
      <NotificationsOff />
      <Reports />
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : !query.data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : group === 'students' ? (
        looking && total === 0 ? (
          <Skeleton />
        ) : total === 0 ? (
          <EmptyCard
            icon="users"
            text={words ? 'Nobody matches.' : 'No students here yet.'}
          />
        ) : (
          <ChatStudents list={students} />
        )
      ) : shown.length === 0 && searchesStudents && looking ? (
        <Skeleton />
      ) : shown.length === 0 && !studentsFound ? (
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
      {query.data && studentsFound && (
        <>
          <SectionTitle title="Students" />
          <ChatStudents list={students} />
        </>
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
