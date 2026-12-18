import { authedApi, unwrap } from '@/core/network/apiClient';
import type { DayOff, NewTest, TestSheet, TestUnit } from './model';

export const classTestsApi = {
  /** The classes and subjects the signed-in teacher may set a test for. */
  async units(): Promise<TestUnit[]> {
    const res = await authedApi.get('/classroom/tests/all');
    return unwrap<{ classes: TestUnit[] }>(res.data).classes;
  },
  /**
   * The days a test may not stand on, from today: no school, an event of the school, a paper of the class's own exam (2026-12-18). Of a class, or
   * of the whole school until one is chosen. Each comes with its words ("19 Dec has Sports Day").
   */
  async daysOff(classId?: string): Promise<DayOff[]> {
    const res = await authedApi.get('/classroom/days-off', {
      params: classId ? { classId, for: 'test' } : {},
    });
    return unwrap<{ items?: DayOff[] }>(res.data).items ?? [];
  },
  async sheet(id: string): Promise<TestSheet> {
    const res = await authedApi.get(`/classroom/tests/${id}`);
    return unwrap<TestSheet>(res.data);
  },
  async add(test: NewTest): Promise<{ id: string }> {
    const res = await authedApi.post('/classroom/tests', test);
    return unwrap<{ id: string }>(res.data);
  },
  /** The subject's teacher moves a test or rewrites it; the class and the subject stay. */
  async update(
    id: string,
    test: Pick<NewTest, 'date' | 'topic' | 'maxMarks'>,
  ): Promise<void> {
    await authedApi.patch(`/classroom/tests/${id}`, test);
  },
  async saveMarks(
    id: string,
    marks: { studentId: string; marks: number | null; absent: boolean }[],
  ): Promise<TestSheet> {
    const res = await authedApi.put(`/classroom/tests/${id}/marks`, { marks });
    return unwrap<TestSheet>(res.data);
  },
  async remove(id: string): Promise<void> {
    await authedApi.delete(`/classroom/tests/${id}`);
  },
};
