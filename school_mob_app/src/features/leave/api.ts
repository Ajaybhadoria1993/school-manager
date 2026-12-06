import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { StaffLeave } from './model';

export const leaveApi = {
  async mine(): Promise<StaffLeave[]> {
    const res = await authedApi.get(ApiEndpoints.myLeaves);
    return unwrap<{ items: StaffLeave[] }>(res.data).items;
  },
  async apply(input: {
    fromDate: string;
    toDate: string | null;
    reason: string;
  }): Promise<StaffLeave> {
    const res = await authedApi.post(ApiEndpoints.myLeaves, input);
    return unwrap<StaffLeave>(res.data);
  },
  async cancel(id: string): Promise<StaffLeave> {
    const res = await authedApi.post(ApiEndpoints.cancelMyLeave(id));
    return unwrap<StaffLeave>(res.data);
  },
};
