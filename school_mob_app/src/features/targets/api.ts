import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { TargetInput, TargetsList } from './model';

export const TARGETS = ['targets'] as const;

export const targetsApi = {
  async list(): Promise<TargetsList> {
    const res = await authedApi.get(ApiEndpoints.targets);
    return unwrap<TargetsList>(res.data);
  },
  async save(body: {
    classId: string;
    sectionId: string | null;
    subjectId: string;
    lines: TargetInput[];
  }): Promise<void> {
    await authedApi.put(ApiEndpoints.targets, body);
  },
};
