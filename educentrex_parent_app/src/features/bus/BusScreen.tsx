/** The child's school bus: where it is while a trip runs, the stop and its times, and who to call. */
import React from 'react';
import { Linking } from 'react-native';
import { clock12 } from '@/core/utils/dates';
import { CardAction } from '@/shared/ui/CardAction';
import { IconTile, ListRow, Note } from '@/shared/ui/kit';
import { EmptyCard } from '@/shared/ui/states';
import { useBus } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { ChildBus, ChildSummary } from '../child/types';
import { BusMap } from './BusMap';
import { busState } from './model';

const call = (mobile: string) =>
  void Linking.openURL(`tel:${mobile}`).catch(() => undefined);

function Bus({ bus }: { bus: ChildBus }) {
  if (!bus.assigned) {
    return (
      <EmptyCard
        icon="bus"
        text="Your child is not on a school bus route. If they should be, please ask the school."
      />
    );
  }
  const state = busState(bus);
  const live = bus.tracking?.live ?? null;
  const times = [
    bus.stop?.pickupTime ? `Pick up ${clock12(bus.stop.pickupTime)}` : null,
    bus.stop?.dropTime ? `Drop ${clock12(bus.stop.dropTime)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <Note
        text={`${state.label}. ${state.detail}`}
        tone={state.tone}
        icon="bus"
      />
      {live ? <BusMap lat={live.lat} lng={live.lng} /> : null}
      {live ? (
        <CardAction
          title="Open in Google Maps"
          onPress={() =>
            void Linking.openURL(
              `https://www.google.com/maps/search/?api=1&query=${live.lat},${live.lng}`,
            ).catch(() => undefined)
          }
        />
      ) : null}
      <ListRow
        lead={<IconTile icon="bus" />}
        title={bus.route?.name ?? 'Route'}
        sub={
          bus.vehicle
            ? `${bus.vehicle.number} · ${bus.vehicle.registrationNumber}`
            : 'Bus not decided yet'
        }
      />
      <ListRow
        lead={<IconTile icon="clock" tone="amber" />}
        title={
          bus.stop
            ? `Boards at ${bus.stop.name}`
            : 'The school will tell you the stop'
        }
        sub={times || null}
      />
      {(
        [
          ['Driver', bus.driver],
          ['Attendant', bus.attendant],
        ] as const
      ).map(([role, person]) =>
        person ? (
          <ListRow
            key={role}
            lead={<IconTile icon="user" tone="green" />}
            title={person.name}
            sub={`${role} · ${person.mobile}`}
            right={
              <CardAction
                title="Call"
                label={`Call ${person.name}`}
                onPress={() => call(person.mobile)}
              />
            }
          />
        ) : null,
      )}
    </>
  );
}

function Body({ child }: { child: ChildSummary }) {
  const query = useBus(child.id);
  return <Loaded query={query}>{bus => <Bus bus={bus} />}</Loaded>;
}

export function BusScreen() {
  return (
    <ChildPage title="School bus">{child => <Body child={child} />}</ChildPage>
  );
}
