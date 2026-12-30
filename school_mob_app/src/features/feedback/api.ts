import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type {
  FeedbackInboxPage,
  FeedbackList,
  FeedbackNote,
  FeedbackTeachers,
  InboxFilter,
} from './model';

export const feedbackApi = {
  async list(studentId: string): Promise<FeedbackList> {
    const res = await authedApi.get(ApiEndpoints.feedback, {
      params: { studentId },
    });
    return unwrap<FeedbackList>(res.data);
  },
  /** The school's list of all feedback, a page at a time: `after` is the last note read (its time and id); `filter` one class, one writer. */
  async inbox(
    after?: { createdAt: string; id: string },
    filter: InboxFilter = {},
  ): Promise<FeedbackInboxPage> {
    const res = await authedApi.get(ApiEndpoints.feedbackInbox, {
      params: {
        ...(after ? { before: after.createdAt, beforeId: after.id } : {}),
        ...(filter.classId ? { classId: filter.classId } : {}),
        ...(filter.by ? { by: filter.by } : {}),
      },
    });
    return unwrap<FeedbackInboxPage>(res.data);
  },
  /** `alsoTeachers`: the school's note also goes to these subject teachers of the child's class (2026-12-30). */
  async add(
    studentId: string,
    text: string,
    alsoTeachers: string[] = [],
  ): Promise<FeedbackNote> {
    const res = await authedApi.post(ApiEndpoints.feedback, {
      studentId,
      text,
      ...(alsoTeachers.length > 0 ? { alsoTeachers } : {}),
    });
    return unwrap<FeedbackNote>(res.data);
  },
  /** An answer under a note (2026-12-30). */
  async reply(id: string, text: string): Promise<FeedbackNote> {
    const res = await authedApi.post(`${ApiEndpoints.feedback}/${id}/replies`, {
      text,
    });
    return unwrap<FeedbackNote>(res.data);
  },
  /** The teachers of a child's class, for the school's "Also send to". */
  async teachers(studentId: string): Promise<FeedbackTeachers> {
    const res = await authedApi.get(`${ApiEndpoints.feedback}/teachers`, {
      params: { studentId },
    });
    return unwrap<FeedbackTeachers>(res.data);
  },
  /** The school's teachers, for the Inbox's "Written by". */
  async allTeachers(): Promise<{ id: string; name: string }[]> {
    const res = await authedApi.get('/staff/teachers', {
      params: { status: 'active' },
    });
    return unwrap<{ items: { id: string; name: string }[] }>(res.data).items;
  },
};
