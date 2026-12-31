import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authedApi, apiErrorMessage, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { queryKeys } from '@/core/query/keys';
import { showToast } from '@/shared/ui/toast';

export interface NotificationItem {
  id: string;
  /** What it is about ('diary.reminder'), and the website's page of it. */
  kind?: string;
  link?: string | null;
  title: string;
  body: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  items: NotificationItem[];
  unread: number;
  hasMore: boolean;
}

export function useNotifications() {
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: async () => {
      const res = await authedApi.get(ApiEndpoints.notifications, {
        params: { limit: 30 },
      });
      return unwrap<NotificationPage>(res.data);
    },
  });
}

export const useUnread = () => useNotifications().data?.unread ?? 0;

/** Marks one (or, with no id, all) as read. */
export function useMarkRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id?: string) =>
      authedApi.post(
        id
          ? ApiEndpoints.readNotification(id)
          : ApiEndpoints.readAllNotifications,
      ),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: queryKeys.notifications }),
    onError: e => showToast(apiErrorMessage(e), true),
  });
}
