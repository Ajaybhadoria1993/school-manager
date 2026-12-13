import { authedApi, unwrap } from '@/core/network/apiClient';
import type { TeacherSettings } from './model';

export interface Subject {
  id: string;
  name: string;
}

export interface AddedTeacher {
  id: string;
  name: string;
  /** Set when a login invitation went out. */
  invite?: { email?: string; sent?: boolean } | null;
}

export interface TeacherSetup {
  settings: TeacherSettings;
  subjects: Subject[];
}

export const teacherAddApi = {
  async setup(): Promise<TeacherSetup> {
    const [settings, subjects] = await Promise.all([
      authedApi
        .get('/staff/teachers/settings')
        .then(r => unwrap<TeacherSettings>(r.data)),
      authedApi
        .get('/subjects', { params: { status: 'active' } })
        .then(r => unwrap<{ items: Subject[] }>(r.data).items),
    ]);
    return { settings, subjects };
  },
  add: async (body: Record<string, unknown>) =>
    unwrap<AddedTeacher>((await authedApi.post('/staff/teachers', body)).data),
};
