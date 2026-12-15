import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { BusChoice } from '@/features/students/model';
import type { MyBus, PersonBus, PersonKind } from './model';

const urlOf = (kind: PersonKind, id: string) =>
  kind === 'teacher'
    ? ApiEndpoints.teacherBus(id)
    : ApiEndpoints.staffMemberBus(id);

export const personBusApi = {
  /** The school's open routes with their bus and stops. */
  choices: async (): Promise<BusChoice[]> =>
    unwrap<{ items?: BusChoice[] }>(
      (await authedApi.get(ApiEndpoints.personBusChoices)).data,
    )?.items ?? [],
  /** The route this person rides now, or null. */
  of: async (kind: PersonKind, id: string): Promise<PersonBus | null> =>
    unwrap<{ bus: PersonBus | null }>((await authedApi.get(urlOf(kind, id))).data)
      ?.bus ?? null,
  /** Puts the person on a route, or takes them off the bus (null). */
  set: async (kind: PersonKind, id: string, routeId: string | null) => {
    await authedApi.put(urlOf(kind, id), { routeId });
  },
  /** The bus of whoever is signed in. */
  mine: async (): Promise<MyBus> =>
    unwrap<MyBus>((await authedApi.get(ApiEndpoints.myBus)).data),
};
