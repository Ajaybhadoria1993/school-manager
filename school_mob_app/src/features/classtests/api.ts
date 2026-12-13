import { authedApi, unwrap } from '@/core/network/apiClient';
import type { NewTest, TestSheet, TestUnit } from './model';

export const classTestsApi = {
  /** The classes and subjects the signed-in teacher may set a test for. */
  async units(): Promise<TestUnit[]> {
    const res = await authedApi.get('/classroom/tests/all');
    return unwrap<{ classes: TestUnit[] }>(res.data).classes;
  },
  /** The days without school from today, of a class (or of the whole school): the test day is not one of them. */
  async daysOff(classId?: string): Promise<{ date: string; reason: string }[]> {
    const res = await authedApi.get('/classroom/days-off', {
      params: classId ? { classId } : {},
    });
    return unwrap<{ items?: { date: string; reason: string }[] }>(res.data)
      .items ?? [];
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
