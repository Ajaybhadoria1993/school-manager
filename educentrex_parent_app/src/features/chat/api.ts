/** The reads and writes of Chat (docs/chat.md). The server answers only with whom this parent may write to. */
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  apiErrorMessage,
  authedApi,
  errorCode,
  unwrap,
} from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { showToast } from '@/shared/ui/toast';
import {
  THREAD_PAGE,
  type ChatPage,
  type ChatPerson,
  type ChatReportInput,
} from './model';

/** Everything of Chat: read again when a message comes on the live line. */
export const CHAT_KEY = ['chat'] as const;
const PEOPLE = [...CHAT_KEY, 'people'] as const;
const UNREAD = [...CHAT_KEY, 'unread'] as const;
const personKey = (id: string) => [...CHAT_KEY, 'person', id] as const;
const threadKey = (id: string) => [...CHAT_KEY, 'thread', id] as const;

async function read<R>(url: string, params?: object): Promise<R> {
  const res = await authedApi.get(url, { params });
  return unwrap<R>(res.data);
}

export const useChatPeople = () =>
  useQuery({
    queryKey: PEOPLE,
    queryFn: () => read<ChatPerson[]>(ApiEndpoints.chatPeople),
  });

/** How many messages wait; null while this school has no Chat (the server refuses it), and then nothing of it is shown. */
export function useChatUnread(): number | null {
  const { data, error } = useQuery({
    queryKey: UNREAD,
    queryFn: () => read<{ unread: number }>(ApiEndpoints.chatUnread),
  });
  return data === undefined || errorCode(error) === 'FEATURE_DISABLED'
    ? null
    : data.unread;
}

/** Who the other one is, and whether they may be written to now; what the list already says is shown until the server has answered. */
export function useChatPerson(userId: string) {
  const client = useQueryClient();
  return useQuery({
    queryKey: personKey(userId),
    queryFn: () => read<ChatPerson>(ApiEndpoints.chatPerson(userId)),
    placeholderData: () =>
      client
        .getQueryData<ChatPerson[]>(PEOPLE)
        ?.find(p => p.userId === userId),
  }).data;
}

/** The newest messages first, then the ones before them on asking. */
export const useChatThread = (userId: string) =>
  useInfiniteQuery({
    queryKey: threadKey(userId),
    queryFn: ({ pageParam }) =>
      read<ChatPage>(ApiEndpoints.chatMessages(userId), {
        ...(pageParam ? { before: pageParam } : {}),
        limit: THREAD_PAGE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => (last.hasMore ? last.items[0]?.id : undefined),
  });

export function useSendChat(userId: string, onSent: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      authedApi.post(ApiEndpoints.chatMessages(userId), { text }),
    onSuccess: () => {
      onSent();
      void client.invalidateQueries({ queryKey: threadKey(userId) });
      void client.invalidateQueries({ queryKey: PEOPLE });
    },
    onError: e => {
      showToast(apiErrorMessage(e), true);
      // Perhaps they may not be written to any more (the class teacher changed a moment ago): the list says so too.
      void client.invalidateQueries({ queryKey: CHAT_KEY });
    },
  });
}

/** Blocks them, hides a message of theirs or takes either back; whatever is on screen of Chat is read again. */
export function useChatSafety(userId: string) {
  const client = useQueryClient();
  const onSuccess = () => client.invalidateQueries({ queryKey: CHAT_KEY });
  const block = useMutation({
    mutationFn: (blocked: boolean) =>
      authedApi.post(ApiEndpoints.chatBlock(userId), { blocked }),
    onSuccess,
  });
  const hide = useMutation({
    mutationFn: ({ id, hidden }: { id: string; hidden: boolean }) =>
      authedApi.post(ApiEndpoints.chatHide(userId, id), { hidden }),
    onSuccess,
  });
  return { block, hide };
}

export const useReportChat = (userId: string) =>
  useMutation({
    mutationFn: (report: ChatReportInput) =>
      authedApi.post(ApiEndpoints.chatReport(userId), report),
  });

export function useReadChat(userId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => authedApi.post(ApiEndpoints.chatRead(userId)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: PEOPLE });
      void client.invalidateQueries({ queryKey: UNREAD });
    },
  });
}
