import React from 'react';
import { ago } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { IconTile, ListRow, Pill } from '@/shared/ui/kit';
import { GlassButton, PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { useMarkRead, useNotifications } from '../api';

export function NotificationsScreen() {
  const navigation = useRootNavigation();
  const query = useNotifications();
  const markRead = useMarkRead();
  const data = query.data;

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
            onPress={item.readAt ? undefined : () => markRead.mutate(item.id)}
            right={item.readAt ? <></> : <Pill text="New" tone="amber" />}
          />
        ))
      ) : (
        <EmptyCard icon="bell" text="Nothing new." />
      )}
    </PageScreen>
  );
}
