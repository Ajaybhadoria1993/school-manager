import { authedApi, unwrap } from '@/core/network/apiClient';
import type { Subject } from '@/features/teachers/add/api';

export interface NamedRole {
  key: string;
  label: string;
}

export interface StaffSetup {
  /** The roles the school named itself, offered before Other. */
  named: NamedRole[];
  /** For someone who also teaches. */
  subjects: Subject[];
}

export interface AddedStaff {
  id: string;
  name: string;
  invite?: { email?: string; sent?: boolean } | null;
}

export const staffAddApi = {
  async setup(): Promise<StaffSetup> {
    const [named, subjects] = await Promise.all([
      authedApi
        .get('/permissions/roles')
        .then(r => unwrap<{ items: NamedRole[] }>(r.data).items)
        // The list stays usable without them.
        .catch(() => [] as NamedRole[]),
      authedApi
        .get('/subjects', { params: { status: 'active' } })
        .then(r => unwrap<{ items: Subject[] }>(r.data).items)
        .catch(() => [] as Subject[]),
    ]);
    return { named, subjects };
  },
  add: async (body: Record<string, unknown>) =>
    unwrap<AddedStaff>((await authedApi.post('/staff/members', body)).data),
};
