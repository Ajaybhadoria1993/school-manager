import React from 'react';
import { ago } from '@/core/utils/dates';
import { useRootNavigation, useTab } from '@/navigation/routes';
import { GlassButton } from '@/shared/ui/GlassButton';
import { IconTile, ListRow, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { useMarkRead, useNotifications } from '../child/api';
import { useChosenChild } from '../child/store';
import type { NotificationItem } from '../child/types';
import { NotificationsOff } from './NotificationsOff';
import { targetOf } from './open';

export function NotificationsScreen() {
  const navigation = useRootNavigation();
  const query = useNotifications();
  const markRead = useMarkRead();
  const tabs = useTab();
  const choose = useChosenChild(s => s.choose);
  const data = query.data;

  const open = (item: NotificationItem) => {
    if (!item.readAt) {
      markRead.mutate(item.id);
    }
    const target = targetOf(item.kind);
    if (!target) {
      return;
    }
    if (item.childId) {
      choose(item.childId);
    }
    if ('tab' in target) {
      tabs.open(target.tab);
      navigation.popToTop();
    } else {
      navigation.navigate(target.page);
    }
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
      <NotificationsOff />
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : query.isError ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : data && data.items.length > 0 ? (
        data.items.map(item => (
          <ListRow
            key={item.id}
            lead={<IconTile icon="bell" tone={item.readAt ? 'grey' : 'brand'} />}
            title={item.title}
            sub={[item.body, ago(item.createdAt)].filter(Boolean).join(' · ')}
            onPress={() => open(item)}
            right={item.readAt ? <></> : <Pill text="New" tone="amber" />}
          />
        ))
      ) : (
        <EmptyCard icon="bell" text="Nothing new." />
      )}
    </PageScreen>
  );
}
