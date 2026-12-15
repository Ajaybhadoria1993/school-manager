/**
 * The child's school bus, laid out like the "Bus Tracking" reference (2026-12-15): what the bus is doing, four figures (bus, where it is now,
 * the route, the child's stop), the live map, the bus details with calls to the driver, and the route's stops with the child's own marked.
 */
import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { colors } from '@/core/theme/theme';
import { clock12 } from '@/core/utils/dates';
import { AppText } from '@/shared/ui/AppText';
import { CardAction } from '@/shared/ui/CardAction';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { Card, IconTile, Note, Pill } from '@/shared/ui/kit';
import { EmptyCard } from '@/shared/ui/states';
import { useBus } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { ChildBus, ChildSummary } from '../child/types';
import { BusMap } from './BusMap';
import { agoWords, busState } from './model';

const call = (mobile: string) =>
  void Linking.openURL(`tel:${mobile}`).catch(() => undefined);

/** One of the four figures: a coloured icon square, what it is, and its value. */
function Figure({
  icon,
  tone,
  label,
  value,
}: {
  icon: IconName;
  tone: 'blue' | 'green' | 'violet' | 'amber';
  label: string;
  value: string;
}) {
  return (
    <Card style={styles.figure}>
      <IconTile icon={icon} tone={tone} size={40} />
      <View style={styles.text}>
        <AppText size={11.5} color={colors.muted} numberOfLines={1}>
          {label}
        </AppText>
        <AppText size={14} weight={800} numberOfLines={2}>
          {value}
        </AppText>
      </View>
    </Card>
  );
}

function Title({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.title}>
      <Icon name={icon} size={20} color={colors.link} />
      <AppText size={15.5} weight={800}>
        {text}
      </AppText>
    </View>
  );
}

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
  const stops = bus.route?.stops ?? [];
  const here = bus.stop?.name;
  const route = bus.route;
  const where = live
    ? `${bus.tracking?.paused ? 'Standing' : 'Moving'}${
        live.speedKmph != null && !bus.tracking?.paused
          ? ` · ${Math.round(live.speedKmph)} km/h`
          : ''
      }`
    : bus.tracking?.lastSeenSeconds != null
    ? `Last seen ${agoWords(bus.tracking.lastSeenSeconds)}`
    : 'Not started';

  return (
    <View style={styles.all}>
      <Note text={`${state.label}. ${state.detail}`} tone={state.tone} icon="bus" />

      <View style={styles.figures}>
        <Figure
          icon="bus"
          tone="blue"
          label={bus.vehicle?.number ?? 'Bus'}
          value={bus.vehicle?.registrationNumber ?? 'Not decided yet'}
        />
        <Figure icon="pin" tone="green" label="Bus now" value={where} />
        <Figure
          icon="route"
          tone="violet"
          label="On route"
          value={
            route?.from && route?.to
              ? `${route.from} → ${route.to}`
              : (route?.name ?? 'Route')
          }
        />
        <Figure
          icon="clock"
          tone="amber"
          label="Your stop"
          value={
            bus.stop
              ? `${bus.stop.name}${
                  bus.stop.pickupTime ? ` · ${clock12(bus.stop.pickupTime)}` : ''
                }`
              : 'The school will tell you'
          }
        />
      </View>

      <Card style={styles.card}>
        <View style={styles.head}>
          <Title icon="pin" text="Live bus location" />
          <Pill
            text={live ? 'Live' : 'Offline'}
            tone={live ? 'green' : 'grey'}
          />
        </View>
        {live ? (
          <>
            <BusMap lat={live.lat} lng={live.lng} />
            <CardAction
              title="Open in Google Maps"
              onPress={() =>
                void Linking.openURL(
                  `https://www.google.com/maps/search/?api=1&query=${live.lat},${live.lng}`,
                ).catch(() => undefined)
              }
            />
          </>
        ) : (
          <AppText size={13} color={colors.muted}>
            The bus shows here on the map while its trip runs.
          </AppText>
        )}
      </Card>

      <Card style={styles.card}>
        <Title icon="bus" text="Bus details" />
        {bus.vehicle ? (
          <View style={styles.row}>
            <IconTile icon="bus" tone="grey" size={36} />
            <View style={styles.text}>
              <AppText size={11.5} color={colors.muted}>
                Bus no.
              </AppText>
              <AppText size={14.5} weight={800}>
                {`${bus.vehicle.number} · ${bus.vehicle.registrationNumber}`}
              </AppText>
            </View>
          </View>
        ) : null}
        {(
          [
            ['Driver', bus.driver],
            ['Attendant', bus.attendant],
          ] as const
        ).map(([role, person]) =>
          person ? (
            <View key={role} style={styles.row}>
              <IconTile icon="user" tone="grey" size={36} />
              <View style={styles.text}>
                <AppText size={11.5} color={colors.muted}>
                  {`${role} · ${person.mobile}`}
                </AppText>
                <AppText size={14.5} weight={800}>
                  {person.name}
                </AppText>
              </View>
              <CardAction
                title="Call"
                label={`Call ${person.name}`}
                onPress={() => call(person.mobile)}
              />
            </View>
          ) : null,
        )}
        <AppText size={12.5} color={colors.muted}>
          {[
            bus.stop?.pickupTime
              ? `Pick up ${clock12(bus.stop.pickupTime)}`
              : null,
            bus.stop?.dropTime ? `Drop ${clock12(bus.stop.dropTime)}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </AppText>
      </Card>

      {stops.length > 0 ? (
        <Card style={styles.card}>
          <Title icon="route" text="Route details" />
          {stops.map((s, i) => {
            const mine = s.name === here;
            return (
              <View
                key={`${i}-${s.name}`}
                style={[styles.stop, mine && styles.mine]}
              >
                <View style={styles.rail}>
                  <View
                    style={[
                      styles.dot,
                      i === 0 && styles.dotStart,
                      mine && styles.dotMine,
                    ]}
                  >
                    {mine ? <Icon name="user" size={11} color={colors.white} /> : null}
                  </View>
                  {i < stops.length - 1 ? <View style={styles.line} /> : null}
                </View>
                <View style={styles.text}>
                  <AppText size={14} weight={800} numberOfLines={1}>
                    {s.name}
                  </AppText>
                  {s.pickupTime ? (
                    <AppText size={12} color={colors.muted}>
                      {i === 0
                        ? `Departure: ${clock12(s.pickupTime)}`
                        : i === stops.length - 1
                        ? `Arrival: ${clock12(s.pickupTime)}`
                        : clock12(s.pickupTime)}
                    </AppText>
                  ) : null}
                </View>
                {mine ? <Pill text="Your stop" tone="blue" /> : null}
              </View>
            );
          })}
        </Card>
      ) : null}
    </View>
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


const styles = StyleSheet.create({
  all: { gap: 12 },
  card: { gap: 10, padding: 16 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  figures: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  figure: { width: '48%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  text: { flex: 1, gap: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 6 },
  mine: { backgroundColor: '#e6eeff' },
  rail: { width: 22, alignItems: 'center' },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#b3bdd3', backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  dotStart: { borderColor: '#047857' },
  dotMine: { borderColor: colors.link, backgroundColor: colors.link },
  line: { position: 'absolute', top: 22, height: 36, width: 2, backgroundColor: colors.border },
});
