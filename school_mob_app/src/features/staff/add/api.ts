import { authedApi, unwrap } from '@/core/network/apiClient';
import type { Subject } from '@/features/teachers/add/api';
import type { LeaderOptions, StaffSettings } from './model';

export interface NamedRole {
  key: string;
  label: string;
}

export interface StaffSetup {
  /** The roles the school named itself, offered before Other. */
  named: NamedRole[];
  /** For someone who also teaches. */
  subjects: Subject[];
  /** Who of the people who run the school may be added, and what they may be given; null when the server did not say. */
  leaders: LeaderOptions | null;
  /** The admin's own role request is already waiting. */
  waiting: boolean;
  /** What the school asks of its staff (Staff > Manage fields); null when the server did not say. */
  settings: StaffSettings | null;
}

export interface AddedStaff {
  id: string;
  name: string;
  invite?: { email?: string; sent?: boolean } | null;
}

export const staffAddApi = {
  async setup(): Promise<StaffSetup> {
    const [named, subjects, leaders, settings] = await Promise.all([
      authedApi
        .get('/permissions/roles')
        .then(r => unwrap<{ items: NamedRole[] }>(r.data).items)
        // The list stays usable without them.
        .catch(() => [] as NamedRole[]),
      authedApi
        .get('/subjects', { params: { status: 'active' } })
        .then(r => unwrap<{ items: Subject[] }>(r.data).items)
        .catch(() => [] as Subject[]),
      authedApi
        .get('/staff/members/leader-options')
        .then(r => unwrap<LeaderOptions>(r.data))
        .catch(() => null),
      authedApi
        .get('/staff/members/settings')
        .then(r => {
          const said = unwrap<Partial<StaffSettings>>(r.data);
          return { fields: said.fields ?? {}, customFields: said.customFields ?? [] };
        })
        // Without them the form asks everything; the server still holds what is mandatory.
        .catch(() => null),
    ]);
    // Only the main admin is told their own post, and only they can have a request for it.
    const waiting = leaders?.adminPost
      ? await authedApi
          .get('/role-change')
          .then(r => unwrap<{ request: { status: string } | null }>(r.data).request?.status === 'pending')
          .catch(() => false)
      : false;
    return { named, subjects, leaders, waiting, settings };
  },
  askRole: async (body: { role: string; reason: string }) =>
    unwrap<unknown>((await authedApi.post('/role-change', body)).data),
  add: async (body: Record<string, unknown>) =>
    unwrap<AddedStaff>((await authedApi.post('/staff/members', body)).data),
};
