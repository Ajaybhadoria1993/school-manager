/** Report, block and hide, and what the admin and the principal do about a report (docs/chat.md > Report and block). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { FULL_ACCESS_ROLES } from '@/core/utils/permissions';
import { chatApi } from './api';
import type { ChatReportAction, ChatReportInput } from './model';

/** Whatever is on screen of Chat is read again. */
function useChatAgain() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: queryKeys.chat });
}

/** Blocks them, hides a message of theirs, or takes either back. */
export function useChatSafety(userId: string) {
  const onSuccess = useChatAgain();
  const block = useMutation({
    mutationFn: (blocked: boolean) => chatApi.block(userId, blocked),
    onSuccess,
  });
  const hide = useMutation({
    mutationFn: ({ id, hidden }: { id: string; hidden: boolean }) =>
      chatApi.hide(userId, id, hidden),
    onSuccess,
  });
  return { block, hide };
}

export const useReportChat = (userId: string) =>
  useMutation({
    mutationFn: (report: ChatReportInput) => chatApi.report(userId, report),
  });

/** The reports are for the admin and the principal; nobody else asks for them. */
export function useChatReports() {
  const { role } = useUser();
  return useQuery({
    queryKey: queryKeys.chatReports,
    queryFn: chatApi.reports,
    enabled: FULL_ACCESS_ROLES.includes(role),
  });
}

export function useActOnReport(reportId: string) {
  const onSuccess = useChatAgain();
  return useMutation({
    mutationFn: (action: ChatReportAction) => chatApi.act(reportId, action),
    onSuccess,
  });
}
