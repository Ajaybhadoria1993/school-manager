import { useInfiniteQuery } from '@tanstack/react-query';
import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';

/** One save (docs/history.md): who did it and their role then, when, what, and before → after. */
export interface HistoryItem {
  id: string;
  at: string;
  by: { name: string; role: string; roleLabel: string | null };
  area: string;
  areaLabel: string;
  did: string;
  detail: string | null;
  link: string | null;
  fields: { key: string; value: string | null }[];
  changes: {
    model: string;
    key: string;
    from: string | null;
    to: string | null;
  }[];
}

interface HistoryPage {
  items: HistoryItem[];
  hasMore: boolean;
}

/** The newest 30 first, then 30 more each time the foot of the list is near. Read again on any save (core/realtime/liveData). */
export function useHistory(filter: { areas?: string[]; record?: string }) {
  return useInfiniteQuery({
    queryKey: ['history', filter.areas?.join(',') ?? '', filter.record ?? ''],
    initialPageParam: '',
    queryFn: async ({ pageParam }) => {
      const res = await authedApi.get(ApiEndpoints.history, {
        params: {
          areas: filter.areas?.length ? filter.areas.join(',') : undefined,
          record: filter.record || undefined,
          before: pageParam || undefined,
        },
      });
      return unwrap<HistoryPage>(res.data);
    },
    getNextPageParam: last =>
      last.hasMore && last.items.length > 0
        ? last.items[last.items.length - 1].id
        : undefined,
  });
}
