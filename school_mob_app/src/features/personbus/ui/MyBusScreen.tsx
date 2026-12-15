/**
 * My bus (2026-12-15, owner): the bus the school gave a teacher or a staff member. What it is doing now (live, stopped, not running), the
 * bus and its driver with a call button, its live place on a Google map in the page (the bus moves as each new position comes), a button
 * that opens it in the Google Maps app, and the route's stops. It reads again every ten seconds while it is open.
 */
import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { clock12 } from '@/core/utils/dates';
import { AppText } from '@/shared/ui/AppText';
import { CardAction } from '@/shared/ui/CardAction';
import { Card, IconTile, Note, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { personBusApi } from '../api';
import { busState, type Crew } from '../model';
import { BusMap } from './BusMap';

const call = (mobile: string) =>
  void Linking.openURL(`tel:${mobile}`).catch(() => undefined);

function Person({ role, person }: { role: string; person: Crew }) {
  return (
    <View style={styles.row}>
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
        icon="phone"
        title="Call"
        label={`Call ${person.name}`}
        onPress={() => call(person.mobile)}
      />
    </View>
  );
}

export function MyBusScreen({ onBack }: { onBack: () => void }) {
  const query = useQuery({
    queryKey: ['personbus', 'mine'],
    queryFn: personBusApi.mine,
    refetchInterval: 10_000,
  });
  const bus = query.data;
  const state = bus?.assigned ? busState(bus) : null;
  const live = bus?.tracking?.live ?? null;
  const stops = bus?.route?.stops ?? [];
  const route = bus?.route;
  return (
    <PageScreen
      title="My bus"
      onBack={onBack}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      {query.isPending ? (
        <Skeleton height={120} />
      ) : query.isError ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : !bus?.assigned ? (
        <EmptyCard
          icon="bus"
          text="No school bus has been given to you. If you need one, please ask the school."
        />
      ) : (
        <View style={styles.all}>
          {state && (
            <Note
              text={`${state.label}. ${state.detail}`}
              tone={state.tone}
              icon="bus"
            />
          )}
          <Card style={styles.card}>
            <View style={styles.head}>
              <AppText size={15.5} weight={800}>
                Live bus location
              </AppText>
              <Pill
                text={live ? 'Live' : 'Offline'}
                tone={live ? 'green' : 'grey'}
              />
            </View>
            {live ? (
              <>
                <AppText size={13} color={colors.muted}>
                  {bus.tracking?.paused
                    ? 'The bus is standing now.'
                    : live.speedKmph != null
                    ? `The bus is moving at ${Math.round(live.speedKmph)} km/h.`
                    : 'The bus is on the road.'}
                </AppText>
                {/* The map stays on screen; each reading (every ten seconds) moves the bus on it. */}
                <BusMap lat={live.lat} lng={live.lng} />
                <CardAction
                  icon="pin"
                  title="Open in Google Maps"
                  label="Open the bus in Google Maps"
                  onPress={() =>
                    void Linking.openURL(
                      `https://www.google.com/maps/search/?api=1&query=${live.lat},${live.lng}`,
                    ).catch(() => undefined)
                  }
                />
              </>
            ) : (
              <AppText size={13} color={colors.muted}>
                The bus shows here while its trip runs.
              </AppText>
            )}
          </Card>

          <Card style={styles.card}>
            <AppText size={15.5} weight={800}>
              Bus details
            </AppText>
            <AppText size={13} color={colors.muted}>
              {route?.from && route?.to
                ? `${route.name} · ${route.from} → ${route.to}`
                : (route?.name ?? 'Route')}
            </AppText>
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
            {bus.driver ? <Person role="Driver" person={bus.driver} /> : null}
            {bus.attendant ? (
              <Person role="Attendant" person={bus.attendant} />
            ) : null}
          </Card>

          {stops.length > 0 ? (
            <Card style={styles.card}>
              <AppText size={15.5} weight={800}>
                Stops
              </AppText>
              {stops.map((s, i) => (
                <View key={`${i}-${s.name}`} style={styles.row}>
                  <AppText size={13} color={colors.muted}>{`${i + 1}.`}</AppText>
                  <View style={styles.text}>
                    <AppText size={14} weight={800}>
                      {s.name}
                    </AppText>
                    {s.pickupTime ? (
                      <AppText size={12} color={colors.muted}>
                        {clock12(s.pickupTime)}
                      </AppText>
                    ) : null}
                  </View>
                </View>
              ))}
            </Card>
          ) : null}
        </View>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  all: { gap: 12 },
  card: { gap: 10, padding: 16 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1, gap: 1 },
});
