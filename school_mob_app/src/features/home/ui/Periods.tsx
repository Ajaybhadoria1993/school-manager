import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { minutesInIndia, todayInIndia } from '@/core/utils/dates';
import { Badge, ListRow, Pill } from '@/shared/ui/kit';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { homeApi } from '../api';
import { periodLines } from '../model';

export function usePeriods(date: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.periods(date),
    queryFn: () => homeApi.periods(date),
    enabled,
  });
}

/** One day of my periods. */
export function Periods({ date }: { date: string }) {
  const query = usePeriods(date);
  if (query.isPending) {
    return (
      <>
        <Skeleton />
        <Skeleton />
      </>
    );
  }
  if (query.isError) {
    return (
      <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
    );
  }
  const day = query.data;
  const lines = periodLines(
    day,
    date === todayInIndia() ? minutesInIndia() : null,
  );
  if (day.holiday || day.off || lines.length === 0) {
    return (
      <EmptyCard
        icon="cal"
        text={
          day.holiday
            ? `Holiday: ${day.holiday}`
            : day.off
            ? 'Your day off.'
            : 'No periods on this day.'
        }
      />
    );
  }
  return (
    <>
      {lines.map(line => (
        <ListRow
          key={line.key}
          lead={<Badge text={line.badge} hot={line.now} />}
          title={line.title}
          sub={line.sub}
          hot={line.now}
          right={
            line.pill ? (
              <Pill text={line.pill.text} tone={line.pill.tone} />
            ) : undefined
          }
        />
      ))}
    </>
  );
}
