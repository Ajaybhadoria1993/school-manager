import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { SentMarks } from '@/features/exams/model';
import type { ChangeRequest, ChangeTarget } from './model';

export const requestsApi = {
  /** The signed-in person's own requests, newest first. */
  async mine(): Promise<ChangeRequest[]> {
    const res = await authedApi.get(ApiEndpoints.myRequests);
    return unwrap<{ items: ChangeRequest[] }>(res.data).items;
  },
  /** For the school admin (and the principal when allowed): the waiting ones, or all; `pending` counts the waiting. */
  async list(
    status: 'pending' | 'all',
  ): Promise<{ items: ChangeRequest[]; pending: number }> {
    const res = await authedApi.get(ApiEndpoints.requests, {
      params: { status },
    });
    return unwrap<{ items: ChangeRequest[]; pending: number }>(res.data);
  },
  /** `newMarks`: what a child's marks are to become; written as the admin accepts. */
  async create(
    target: ChangeTarget,
    reason: string,
    newMarks?: Omit<SentMarks, 'studentId'>,
  ): Promise<ChangeRequest> {
    const res = await authedApi.post(ApiEndpoints.requests, {
      ...target,
      reason,
      ...(newMarks ? { newMarks } : {}),
    });
    return unwrap<ChangeRequest>(res.data);
  },
  async decide(id: string, approve: boolean): Promise<ChangeRequest> {
    const res = await authedApi.post(ApiEndpoints.decideRequest(id), {
      approve,
    });
    return unwrap<ChangeRequest>(res.data);
  },
};
