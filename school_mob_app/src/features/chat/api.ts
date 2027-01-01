import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import {
  THREAD_PAGE,
  type ChatMessage,
  type ChatPage,
  type ChatPerson,
  type ChatReport,
  type ChatReportAction,
  type ChatReportInput,
  type ChatStudentsPage,
} from './model';

export const chatApi = {
  async people(): Promise<ChatPerson[]> {
    const res = await authedApi.get(ApiEndpoints.chatPeople);
    return unwrap<ChatPerson[]>(res.data);
  },
  /** Who the other one is, and whether I may write to them now. */
  async person(userId: string): Promise<ChatPerson> {
    const res = await authedApi.get(ApiEndpoints.chatPerson(userId));
    return unwrap<ChatPerson>(res.data);
  },
  /** The children whose parents I may write to, found by the child's or the parent's name. */
  async students(search: string, page: number): Promise<ChatStudentsPage> {
    const res = await authedApi.get(ApiEndpoints.chatStudents, {
      params: { page, ...(search ? { q: search } : {}) },
    });
    return unwrap<ChatStudentsPage>(res.data);
  },
  /** How many messages wait for me in all. */
  async unread(): Promise<number> {
    const res = await authedApi.get(ApiEndpoints.chatUnread);
    return unwrap<{ unread: number }>(res.data).unread;
  },
  /** The newest messages; with `before` (a message id), the ones before it. */
  async messages(userId: string, before?: string): Promise<ChatPage> {
    const res = await authedApi.get(ApiEndpoints.chatMessages(userId), {
      params: { ...(before ? { before } : {}), limit: THREAD_PAGE },
    });
    return unwrap<ChatPage>(res.data);
  },
  async send(userId: string, text: string): Promise<ChatMessage> {
    const res = await authedApi.post(ApiEndpoints.chatMessages(userId), {
      text,
    });
    return unwrap<ChatMessage>(res.data);
  },
  async read(userId: string): Promise<void> {
    await authedApi.post(ApiEndpoints.chatRead(userId));
  },
  async block(userId: string, blocked: boolean): Promise<void> {
    await authedApi.post(ApiEndpoints.chatBlock(userId), { blocked });
  },
  /** Takes one of their messages off my own screen, or puts it back. */
  async hide(userId: string, id: string, hidden: boolean): Promise<void> {
    await authedApi.post(ApiEndpoints.chatHide(userId, id), { hidden });
  },
  async report(userId: string, report: ChatReportInput): Promise<void> {
    await authedApi.post(ApiEndpoints.chatReport(userId), report);
  },
  /** What was reported in the school: for the admin and the principal. */
  async reports(): Promise<ChatReport[]> {
    const res = await authedApi.get(ApiEndpoints.chatReports);
    return unwrap<ChatReport[]>(res.data);
  },
  async act(reportId: string, action: ChatReportAction): Promise<void> {
    await authedApi.post(ApiEndpoints.chatReportAct(reportId), { action });
  },
};
