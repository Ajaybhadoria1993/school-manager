/** The School bus window of a teacher or staff row: choose the route (or none) and save. */
import type { AskSpec } from '@/shared/ui/AskWindow';
import { personBusApi } from './api';
import type { PersonKind } from './model';

export async function askPersonBus(
  kind: PersonKind,
  id: string,
  name: string,
): Promise<AskSpec> {
  const [routes, now] = await Promise.all([
    personBusApi.choices(),
    personBusApi.of(kind, id),
  ]);
  const options = routes.map(r => ({
    id: r.id,
    label: r.vehicle ? `${r.name} · ${r.vehicle}` : r.name,
  }));
  // A route closed since stays shown as saved.
  if (now && !routes.some(r => r.id === now.routeId)) {
    options.unshift({ id: now.routeId, label: `${now.routeName} (closed)` });
  }
  return {
    title: `School bus · ${name}`,
    note: options.length === 0 ? 'The school has no route yet.' : undefined,
    start: { routeId: now?.routeId ?? '' },
    fields: () => [
      {
        key: 'routeId',
        label: 'Route',
        kind: 'choice',
        options,
        clearable: true,
      },
    ],
    send: ({ text }) => personBusApi.set(kind, id, text.routeId || null),
    done: 'School bus saved',
    save: 'Save bus',
  };
}
