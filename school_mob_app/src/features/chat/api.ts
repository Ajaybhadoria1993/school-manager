import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import {
  THREAD_PAGE,
  type ChatMessage,
  type ChatPage,
  type ChatPerson,
} from './model';

export const chatApi = {
  async people(): Promise<ChatPerson[]> {
    const res = await authedApi.get(ApiEndpoints.chatPeople);
    return unwrap<ChatPerson[]>(res.data);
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
};
