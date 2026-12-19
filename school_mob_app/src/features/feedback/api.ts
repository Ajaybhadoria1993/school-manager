import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { FeedbackInboxPage, FeedbackList, FeedbackNote } from './model';

export const feedbackApi = {
  async list(studentId: string): Promise<FeedbackList> {
    const res = await authedApi.get(ApiEndpoints.feedback, {
      params: { studentId },
    });
    return unwrap<FeedbackList>(res.data);
  },
  /** The school's list of all feedback, a page at a time: `after` is the last note read (its time and id). */
  async inbox(after?: {
    createdAt: string;
    id: string;
  }): Promise<FeedbackInboxPage> {
    const res = await authedApi.get(ApiEndpoints.feedbackInbox, {
      params: after ? { before: after.createdAt, beforeId: after.id } : {},
    });
    return unwrap<FeedbackInboxPage>(res.data);
  },
  async add(studentId: string, text: string): Promise<FeedbackNote> {
    const res = await authedApi.post(ApiEndpoints.feedback, {
      studentId,
      text,
    });
    return unwrap<FeedbackNote>(res.data);
  },
};
