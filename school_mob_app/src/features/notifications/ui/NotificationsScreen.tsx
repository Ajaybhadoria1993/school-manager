import React from 'react';
import { useUser } from '@/core/session/sessionStore';
import { ago } from '@/core/utils/dates';
import { openRoute, useRootNavigation } from '@/navigation/routes';
import { IconTile, ListRow, Pill } from '@/shared/ui/kit';
import { GlassButton, PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { useMarkRead, useNotifications, type NotificationItem } from '../api';
import { targetOf } from '../open';

export function NotificationsScreen() {
  const navigation = useRootNavigation();
  const user = useUser();
  const query = useNotifications();
  const markRead = useMarkRead();
  const data = query.data;

  /** A press reads a new one, and opens the page it is about (also when it was read before). */
  const press = (item: NotificationItem) => {
    const target = targetOf(item, user);
    if (item.readAt && !target) {
      return undefined;
    }
    return () => {
      if (!item.readAt) {
        markRead.mutate(item.id);
      }
      if (target) {
        openRoute(navigation, target);
      }
    };
  };

  return (
    <PageScreen
      title="Notifications"
      sub={data?.unread ? `${data.unread} new` : undefined}
      onBack={() => navigation.goBack()}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
      action={
        data?.unread ? (
          <GlassButton
            icon="check"
            label="Mark all read"
            onPress={() => markRead.mutate(undefined)}
          />
        ) : undefined
      }
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : query.isError ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : data && data.items.length > 0 ? (
        data.items.map(item => (
          <ListRow
            key={item.id}
            lead={<IconTile icon="bell" tone={item.readAt ? 'grey' : 'blue'} />}
            title={item.title}
            sub={[item.body, ago(item.createdAt)].filter(Boolean).join(' · ')}
            onPress={press(item)}
            // One that was read and opens a page has the row's own arrow.
            right={
              item.readAt ? undefined : <Pill text="New" tone="amber" />
            }
          />
        ))
      ) : (
        <EmptyCard icon="bell" text="Nothing new." />
      )}
    </PageScreen>
  );
}
