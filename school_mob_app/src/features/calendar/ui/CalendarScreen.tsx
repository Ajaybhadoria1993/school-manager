/** The school's holidays and events of the next months (read only). */
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { addDays, todayInIndia } from '@/core/utils/dates';
import { homeApi } from '@/features/home/api';
import { EventRow } from '@/features/home/ui/ComingUp';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';

const DAYS = 90;

export function CalendarScreen({
  onBack,
  tab,
}: {
  onBack?: () => void;
  tab?: boolean;
}) {
  const from = todayInIndia();
  const to = addDays(from, DAYS);
  const query = useQuery({
    queryKey: queryKeys.calendar(from, to),
    queryFn: () => homeApi.calendar(from, to),
  });
  return (
    <PageScreen
      title="Calendar"
      sub="Next three months"
      onBack={onBack}
      tab={tab}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : query.isError ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data && query.data.length > 0 ? (
        query.data.map(item => (
          <EventRow key={item.id ?? item.title + item.startDate} item={item} />
        ))
      ) : (
        <EmptyCard icon="cal" text="Nothing on the calendar." />
      )}
    </PageScreen>
  );
}
