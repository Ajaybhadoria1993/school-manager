/** The shape of every page about a child: which child (when there is more than one), pull to read again, then the page. */
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { useRootNavigation } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { useChildren } from './api';
import { useChosenChild } from './store';
import type { ChildSummary } from './types';

/** The chosen child, else the first. */
export function useChild() {
  const query = useChildren();
  const id = useChosenChild(s => s.id);
  const items = query.data?.items ?? [];
  return {
    query,
    items,
    child: items.find(c => c.id === id) ?? items[0] ?? null,
  };
}

export function useRefreshAll() {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  return {
    refreshing,
    onRefresh: () => {
      setRefreshing(true);
      void client
        .refetchQueries({ type: 'active' })
        .finally(() => setRefreshing(false));
    },
  };
}

export function ChildChips({
  items,
  active,
}: {
  items: ChildSummary[];
  active: string;
}) {
  const choose = useChosenChild(s => s.choose);
  if (items.length < 2) {
    return null;
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      {items.map(c => {
        const on = c.id === active;
        return (
          <Pressable
            key={c.id}
            onPress={() => choose(c.id)}
            accessibilityRole="tab"
            accessibilityLabel={c.name}
            accessibilityState={{ selected: on }}
            style={[styles.chip, on && styles.on]}
          >
            <AppText
              size={13}
              weight={700}
              color={on ? colors.white : colors.navy}
            >
              {c.name.split(' ')[0]}
              {c.place ? ` · ${c.place.label}` : ''}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function ChildPage({
  title,
  tab,
  action,
  children,
}: {
  title: string;
  /** A page of the bottom bar: no Back, room for the bar. */
  tab?: boolean;
  action?: React.ReactNode;
  children: (child: ChildSummary) => React.ReactNode;
}) {
  const navigation = useRootNavigation();
  const { query, items, child } = useChild();
  const refresh = useRefreshAll();
  return (
    <PageScreen
      title={title}
      sub={
        child
          ? [child.name, child.place?.label].filter(Boolean).join(' · ')
          : undefined
      }
      tab={tab}
      action={action}
      onBack={tab ? undefined : () => navigation.goBack()}
      {...refresh}
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : query.isError ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : child ? (
        <>
          <ChildChips items={items} active={child.id} />
          {/* Another child is another page: nothing typed or opened carries over. */}
          <React.Fragment key={child.id}>{children(child)}</React.Fragment>
        </>
      ) : (
        <EmptyCard icon="users" text="No child is studying here now." />
      )}
    </PageScreen>
  );
}

/** Waiting and failure of one read, the same everywhere. */
export function Loaded<T>({
  query,
  children,
}: {
  query: {
    data: T | undefined;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  children: (data: T) => React.ReactNode;
}) {
  if (query.data !== undefined) {
    return <>{children(query.data)}</>;
  }
  if (query.isError) {
    return (
      <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
    );
  }
  return (
    <>
      <Skeleton />
      <Skeleton />
    </>
  );
}

const styles = StyleSheet.create({
  chips: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  on: { backgroundColor: colors.navy, borderColor: colors.navy },
});
