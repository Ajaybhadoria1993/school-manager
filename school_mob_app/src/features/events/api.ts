/** Events and functions (`/school-events`, docs/events.md). Every rule (who may, closed year, money taken) is the server's. */
import { authedApi, unwrap } from '@/core/network/apiClient';
import type {
  EventBody,
  EventList,
  EventReceipt,
  EventStudent,
  SchoolEvent,
} from './model';

export const eventKeys = {
  list: ['events', 'list'] as const,
  one: (id: string) => ['events', 'one', id] as const,
  children: (id: string) => ['events', 'children', id] as const,
  receipts: (id: string) => ['events', 'receipts', id] as const,
  classes: ['events', 'classes'] as const,
};

export const eventsApi = {
  async list(): Promise<EventList> {
    return unwrap<EventList>((await authedApi.get('/school-events')).data);
  },
  async one(id: string): Promise<SchoolEvent> {
    return unwrap<SchoolEvent>(
      (await authedApi.get(`/school-events/${id}`)).data,
    );
  },
  /** Every child of the event at once; the screen filters them (one read, however the chips are pressed). */
  async children(id: string): Promise<EventStudent[]> {
    return unwrap<{ items: EventStudent[] }>(
      (await authedApi.get(`/school-events/${id}/students`)).data,
    ).items;
  },
  async receipts(id: string): Promise<EventReceipt[]> {
    return unwrap<{ items: EventReceipt[] }>(
      (await authedApi.get(`/school-events/${id}/receipts`)).data,
    ).items;
  },
  /** The school's classes, for "Some classes". */
  async classes(): Promise<{ id: string; name: string }[]> {
    const s = unwrap<{ classes: { id: string; name: string }[] }>(
      (await authedApi.get('/academics/structure')).data,
    );
    return s.classes.map(c => ({ id: c.id, name: c.name }));
  },
  async save(id: string | null, body: EventBody): Promise<SchoolEvent> {
    const res = id
      ? await authedApi.put(`/school-events/${id}`, body)
      : await authedApi.post('/school-events', body);
    return unwrap<SchoolEvent>(res.data);
  },
  async remove(id: string): Promise<void> {
    await authedApi.delete(`/school-events/${id}`);
  },
  async pay(
    id: string,
    studentId: string,
    body: {
      amount: number;
      mode: string;
      paidOn: string;
      reference?: string;
      note?: string;
    },
  ): Promise<EventReceipt> {
    return unwrap<EventReceipt>(
      (
        await authedApi.post(
          `/school-events/${id}/students/${studentId}/payments`,
          body,
        )
      ).data,
    );
  },
  /** An event children choose: yes, no, or not asked again (null). */
  async choose(
    id: string,
    studentId: string,
    joining: boolean | null,
  ): Promise<EventStudent> {
    return unwrap<EventStudent>(
      (
        await authedApi.post(
          `/school-events/${id}/students/${studentId}/choice`,
          { joining },
        )
      ).data,
    );
  },
};
