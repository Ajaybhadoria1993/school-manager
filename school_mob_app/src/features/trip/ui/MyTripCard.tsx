/**
 * The driver's trip on their home, laid out like the "Bus Tracking" reference: four figures (bus, current location, route, due at school), the
 * bus's last position with a button to open it on the map, the bus details with Start / Pause / Resume / End trip (each asked once more) and
 * passing today's ride to another driver with the reason, the route's stops with their times (the next one marked) and how many children
 * ride this bus. While a trip runs the phone shares its position with the school, also with the screen off; the school and the parents of
 * the children on the route see the bus on their map.
 */
import React, { useEffect, useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFeatureOff } from '@/core/features/features';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors } from '@/core/theme/theme';
import { clock12 } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AskWindow, type AskSpec } from '@/shared/ui/AskWindow';
import { FeatureGate } from '@/shared/ui/FeatureGate';
import type { IconName } from '@/shared/ui/Icon';
import { Icon } from '@/shared/ui/Icon';
import { Card, IconTile, Note, Pill } from '@/shared/ui/kit';
import { showToast } from '@/shared/ui/toast';
import { tripApi, type TripVehicle } from '../api';
import { agoShort, etaMinutes, inWords, minutesOf, pickRoute, timeline } from '../driverTrip';
import { tracker, type TripStatus } from '../tracker';

/** How often the card asks the phone's service how it is doing. */
const LOOK_EVERY_MS = 3000;
/** How often it asks the school while no trip runs: a ride may have been passed to this driver. */
const READ_EVERY_MS = 30_000;
/** While a trip runs it asks more often, so the bus's position and the next stop stay fresh. */
const READ_RUNNING_EVERY_MS = 10_000;
/** A position older than this is shown as "last seen". */
const LIVE_WITHIN_SECONDS = 120;
const PAUSE_REASONS = [
  'Puncture',
  'Breakdown',
  'Traffic jam',
  'Fuel',
  'Waiting for a student',
];

function usePhone() {
  const [status, setStatus] = useState<TripStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const look = React.useCallback(async () => {
    setStatus(await tracker.status());
    setNow(Date.now());
  }, []);
  useEffect(() => {
    void look();
    const timer = setInterval(() => void look(), LOOK_EVERY_MS);
    return () => clearInterval(timer);
  }, [look]);
  return { status, now, look };
}

const sentWords = (status: TripStatus, now: number) => {
  if (!status.lastSentAt) {
    return 'Getting the location…';
  }
  const seconds = Math.max(0, Math.round((now - status.lastSentAt) / 1000));
  const speed =
    status.speedKmph != null ? ` · ${Math.round(status.speedKmph)} km/h` : '';
  return `Sent ${agoShort(seconds)} ago${speed}`;
};

/** The "are you sure" box before a step of the trip. */
const sure = (title: string, message: string, yes: string, run: () => void) =>
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: yes, onPress: run },
  ]);

/** One of the four figures: a coloured icon square, what it is, and its value. */
function Figure({
  icon,
  tone,
  label,
  value,
}: {
  icon: IconName;
  tone: 'blue' | 'green' | 'violet' | 'sky';
  label: string;
  value: string;
}) {
  return (
    <Card style={styles.figure}>
      <IconTile icon={icon} tone={tone} size={40} />
      <View style={styles.figureText}>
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

function Detail({
  icon,
  label,
  value,
}: {
  icon: IconName;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detail}>
      <IconTile icon={icon} tone="grey" size={36} />
      <View style={styles.figureText}>
        <AppText size={11.5} color={colors.muted}>
          {label}
        </AppText>
        <AppText size={14.5} weight={800}>
          {value}
        </AppText>
      </View>
    </View>
  );
}

/**
 * One bus as the driver reads it: the figures, where it was last seen, the details with the trip's buttons (`children`), the route and the
 * children on it.
 */
function BusView({
  vehicle,
  now,
  running,
  paused,
  children,
}: {
  vehicle: TripVehicle;
  now: number;
  running: boolean;
  paused: { reason: string } | null;
  children: React.ReactNode;
}) {
  const clockNow = new Date(now);
  const nowMinutes = clockNow.getHours() * 60 + clockNow.getMinutes();
  const stopped = vehicle.plan.filter(r => r.stops.length > 0);
  const route = pickRoute(stopped, nowMinutes);
  const stops = route ? timeline(route, nowMinutes) : [];
  const next = stops.find(s => s.next);
  const nextIn = next ? (minutesOf(next.time) ?? 0) - nowMinutes : null;
  const eta = running && route ? etaMinutes(route, nowMinutes) : null;
  const last = stops[stops.length - 1];
  const at = vehicle.position;
  const age = at
    ? Math.max(0, Math.round((now - new Date(at.recordedAt).getTime()) / 1000))
    : 0;
  const live = !!at && at.isLive && age <= LIVE_WITHIN_SECONDS;
  const where = !at
    ? 'Not started'
    : live
    ? `Live${at.speedKmph != null ? ` · ${Math.round(at.speedKmph)} km/h` : ''}`
    : `Last seen ${agoShort(age)} ago`;

  return (
    <View style={styles.view}>
      {vehicle.from ? (
        <Note
          text={`${vehicle.from.name} gave you today's ride${
            vehicle.from.reason ? `: ${vehicle.from.reason}` : ''
          }`}
          tone="blue"
          icon="bus"
        />
      ) : null}

      <View style={styles.figures}>
        <Figure
          icon="bus"
          tone="blue"
          label={vehicle.number}
          value={vehicle.registrationNumber}
        />
        <Figure icon="pin" tone="green" label="Current location" value={where} />
        <Figure
          icon="route"
          tone="violet"
          label="On route"
          value={
            route
              ? route.from && route.to
                ? `${route.from} → ${route.to}`
                : route.name
              : 'No route'
          }
        />
        <Figure
          icon="clock"
          tone="sky"
          label="Due at school"
          value={
            eta != null
              ? inWords(eta)
              : last?.time
              ? clock12(last.time)
              : '—'
          }
        />
      </View>

      <Card style={styles.card}>
        <View style={styles.head}>
          <View style={styles.title}>
            <Icon name="pin" size={20} color={colors.link} />
            <AppText size={15.5} weight={800}>
              Live bus location
            </AppText>
          </View>
          {at ? (
            <Pill text={live ? 'Live' : 'Offline'} tone={live ? 'green' : 'grey'} />
          ) : null}
        </View>
        <AppText size={13} color={colors.muted}>
          {at
            ? `${where}${live ? ` · updated ${agoShort(age)} ago` : ''}`
            : 'Start the trip and the bus shows here.'}
        </AppText>
        {at ? (
          <AppButton
            title="View full map"
            icon="pin"
            ghost
            onPress={() =>
              void Linking.openURL(
                `https://www.google.com/maps/search/?api=1&query=${at.lat},${at.lng}`,
              )
            }
          />
        ) : null}
      </Card>

      <Card style={styles.card}>
        <View style={styles.head}>
          <View style={styles.title}>
            <Icon name="bus" size={20} color={colors.link} />
            <AppText size={15.5} weight={800}>
              Bus details
            </AppText>
          </View>
          <Pill
            text={paused ? 'Paused' : running ? 'Running' : 'Ready'}
            tone={paused ? 'amber' : running ? 'green' : 'grey'}
          />
        </View>
        <Detail icon="bus" label="Bus no." value={vehicle.number} />
        <Detail icon="user" label="Driver" value={vehicle.driver.name} />
        <Detail icon="phone" label="Mobile" value={vehicle.driver.mobile} />
        <View style={styles.next}>
          <View style={styles.figureText}>
            <AppText size={11.5} color={colors.muted}>
              Next stop
            </AppText>
            <AppText size={15} weight={800} numberOfLines={1}>
              {next?.name ?? '—'}
            </AppText>
          </View>
          {next ? (
            <AppText size={14} weight={800} color={colors.link}>
              {nextIn! > 0 ? inWords(nextIn!) : clock12(next.time!)}
            </AppText>
          ) : null}
        </View>
        {children}
      </Card>

      <Card style={styles.card}>
        <View style={styles.title}>
          <Icon name="route" size={20} color={colors.link} />
          <AppText size={15.5} weight={800}>
            Route details
          </AppText>
        </View>
        {stopped.length === 0 ? (
          <AppText size={13} color={colors.muted}>
            No stops have been added to this bus's route yet.
          </AppText>
        ) : (
          stopped.map(r => (
            <View key={r.name} style={styles.route}>
              {stopped.length > 1 ? (
                <AppText size={14} weight={800}>
                  {r.name}
                </AppText>
              ) : null}
              {r.afternoonStart ? (
                <AppText size={12} color={colors.muted}>
                  {`Leaves school ${clock12(r.afternoonStart)}`}
                </AppText>
              ) : null}
              {timeline(r, nowMinutes).map((s, i, all) => (
                <View
                  key={`${i}-${s.name}`}
                  style={[styles.stop, s.next && styles.stopNext]}
                >
                  <View style={styles.rail}>
                    <View
                      style={[
                        styles.dot,
                        s.kind === 'start' && styles.dotStart,
                        s.next && styles.dotNext,
                        s.kind === 'end' && !s.next && styles.dotEnd,
                      ]}
                    >
                      {s.next ? <Icon name="bus" size={11} color={colors.white} /> : null}
                    </View>
                    {i < all.length - 1 ? <View style={styles.line} /> : null}
                  </View>
                  <View style={styles.figureText}>
                    <AppText size={14} weight={800} numberOfLines={1}>
                      {s.name}
                    </AppText>
                    {s.time ? (
                      <AppText size={12} color={colors.muted}>
                        {s.kind === 'start'
                          ? `Departure: ${clock12(s.time)}`
                          : s.kind === 'end'
                          ? `Arrival: ${clock12(s.time)}`
                          : clock12(s.time)}
                      </AppText>
                    ) : null}
                  </View>
                  {s.next ? <Pill text="Next stop" tone="blue" /> : null}
                </View>
              ))}
            </View>
          ))
        )}
      </Card>

      <Card style={styles.card}>
        <View style={styles.title}>
          <Icon name="users" size={20} color={colors.link} />
          <AppText size={15.5} weight={800}>
            Students on this bus
          </AppText>
        </View>
        <AppText size={30} weight={800}>
          {String(vehicle.students)}
        </AppText>
        <AppText size={13} color={colors.muted}>
          {`${vehicle.students === 1 ? 'Student' : 'Students'} placed on ${
            stopped.length > 1 ? 'its routes' : 'this route'
          }`}
        </AppText>
      </Card>
    </View>
  );
}

/** The switches that take the trip away from a school. */
const TRIP_FEATURES = ['transport', 'busTracking'];

export function MyTripCard() {
  const off = useFeatureOff(...TRIP_FEATURES);
  const client = useQueryClient();
  const phone = usePhone();
  const running = !!phone.status?.running;
  const query = useQuery({
    queryKey: ['my-trip'],
    queryFn: tripApi.mine,
    refetchInterval: q =>
      q.state.data?.isDriver
        ? running
          ? READ_RUNNING_EVERY_MS
          : READ_EVERY_MS
        : false,
  });
  const [ask, setAsk] = useState<AskSpec | null>(null);

  const after = async () => {
    await phone.look();
    await client.invalidateQueries({ queryKey: ['my-trip'] });
  };
  const start = useMutation({
    mutationFn: async (v: TripVehicle) => {
      const missing = await tracker.missing();
      if (missing) {
        throw new Error(missing);
      }
      await tripApi.start(v.id);
    },
    onError: e => showToast(apiErrorMessage(e), true),
    onSettled: after,
  });
  const end = useMutation({
    mutationFn: tripApi.end,
    onSuccess: () => showToast('Trip ended'),
    // The phone has already stopped; the school sees the bus go quiet in two minutes.
    onError: () => showToast('Sharing stopped. No internet to tell the school.'),
    onSettled: after,
  });
  /** Resume and take back: one call, with the server's words when it refuses. */
  const step = useMutation({
    mutationFn: async (run: { send: () => Promise<void>; done: string }) => {
      await run.send();
      showToast(run.done);
    },
    onError: e => showToast(apiErrorMessage(e), true),
    onSettled: after,
  });

  // Switched off: the phone stops sharing at once. The school refuses the positions anyway.
  const { look } = phone;
  useEffect(() => {
    if (off && running) {
      void tracker.stop().then(look);
    }
  }, [off, running, look]);

  const trip = query.data;
  if (!trip?.isDriver) {
    return null;
  }
  const busy = start.isPending || end.isPending || step.isPending;
  const paused = running ? trip.running?.paused ?? null : null;
  // Until the school's answer says which bus runs (a moment after Start), a driver with one bus is on that one.
  const onRoad =
    trip.vehicles.find(v => v.id === trip.running?.vehicleId) ??
    (trip.vehicles.length === 1 ? trip.vehicles[0] : undefined);

  const askPause = () =>
    setAsk({
      title: 'Pause the trip?',
      note: 'The school is told why. The bus stays on the map where it is.',
      fields: () => [
        {
          key: 'reason',
          label: 'Why are you stopping?',
          kind: 'text',
          max: 200,
          picks: PAUSE_REASONS,
        },
      ],
      check: v => ({
        reason: v.text.reason?.trim() ? undefined : 'Say why you are stopping',
      }),
      send: v => tripApi.pause(v.text.reason.trim()),
      done: 'Trip paused',
      save: 'Pause trip',
    });

  const askGive = (vehicle: TripVehicle) => {
    const onThisPhone = running && trip.running?.vehicleId === vehicle.id;
    setAsk({
      title: "Give today's ride?",
      note: onThisPhone
        ? `${vehicle.number} goes to the driver you choose, for today. Your running trip ends now.`
        : `${vehicle.number} goes to the driver you choose, for today.`,
      fields: () => [
        {
          key: 'driver',
          label: 'Which driver?',
          kind: 'choice',
          options: trip.drivers.map(d => ({ id: d.id, label: d.name })),
        },
        {
          key: 'reason',
          label: 'Reason (optional)',
          kind: 'text',
          max: 200,
          long: true,
        },
      ],
      check: v => ({
        driver: v.text.driver ? undefined : 'Choose the driver',
      }),
      send: v =>
        tripApi.handover(
          vehicle.id,
          v.text.driver,
          (v.text.reason ?? '').trim(),
          onThisPhone,
        ),
      done: "Today's ride given",
      save: 'Give ride',
    });
  };

  const endTrip = (
    <AppButton
      title="End trip"
      icon="close"
      loading={end.isPending}
      disabled={busy}
      onPress={() =>
        sure(
          'End the trip?',
          'Your location will not be shared any more.',
          'End trip',
          () => end.mutate(),
        )
      }
    />
  );

  // A trip that was running when the school switched this off can still be ended; everything else is greyed.
  if (off && (running || trip.running)) {
    return (
      <Card style={styles.card}>
        <Note
          text="Live tracking is turned off for your school. Your location is not shared. End the trip."
          tone="amber"
          icon="bus"
        />
        {endTrip}
      </Card>
    );
  }

  const give = (vehicle: TripVehicle) =>
    trip.drivers.length > 0 && (
      <AppButton
        title="Give today's ride to another driver"
        ghost
        disabled={busy}
        onPress={() => askGive(vehicle)}
      />
    );

  return (
    <FeatureGate features={TRIP_FEATURES}>
      <View style={styles.all}>
        {!tracker.supported ? (
          <Note text="Start the trip on an Android phone." tone="amber" icon="bus" />
        ) : null}

        {/* Why the last trip stopped by itself, or that the school still counts one this phone is not sending. */}
        {!running && phone.status?.problem ? (
          <Note text={phone.status.problem} tone="red" icon="bus" />
        ) : !running && trip.running ? (
          <Note
            text="A trip is open but this phone is not sharing. Start it again."
            tone="amber"
            icon="bus"
          />
        ) : null}
        {trip.message ? <Note text={trip.message} tone="amber" icon="bus" /> : null}

        {tracker.supported && running ? (
          onRoad ? (
            <BusView
              vehicle={onRoad}
              now={phone.now}
              running
              paused={paused}
            >
              <AppText size={13} color={colors.muted}>
                {sentWords(phone.status!, phone.now)}
              </AppText>
              {phone.status?.problem ? (
                <Note text={phone.status.problem} tone="amber" icon="bus" />
              ) : null}
              {paused ? (
                <>
                  <Note text={`Paused: ${paused.reason}`} tone="amber" icon="bus" />
                  <AppButton
                    title="Resume trip"
                    icon="bus"
                    loading={step.isPending}
                    disabled={busy}
                    onPress={() =>
                      sure(
                        'Resume the trip?',
                        'The school is told that you are moving again.',
                        'Resume',
                        () =>
                          step.mutate({
                            send: tripApi.resume,
                            done: 'Trip resumed',
                          }),
                      )
                    }
                  />
                </>
              ) : (
                <AppButton
                  title="Pause trip"
                  ghost
                  disabled={busy}
                  onPress={askPause}
                />
              )}
              {endTrip}
              {give(onRoad)}
              <AppText size={12} color={colors.muted}>
                You can lock the phone or use other apps: your location is still
                shared. Press End trip when you are done.
              </AppText>
              <AppButton
                title="Battery settings"
                ghost
                onPress={() => void tracker.openBatterySettings()}
              />
            </BusView>
          ) : null
        ) : (
          trip.vehicles.map(v => (
            <BusView key={v.id} vehicle={v} now={phone.now} running={false} paused={null}>
              <AppButton
                title={
                  trip.vehicles.length > 1 ? `Start trip: ${v.number}` : 'Start trip'
                }
                icon="bus"
                loading={start.isPending && start.variables?.id === v.id}
                disabled={busy}
                onPress={() =>
                  sure(
                    `Start the trip of ${v.number}?`,
                    "While the trip runs, this phone's location is shared with the school and the parents on this route, even when the app is in the background or the screen is off. It stops when you end the trip.",
                    'Start trip',
                    () => start.mutate(v),
                  )
                }
              />
              {give(v)}
            </BusView>
          ))
        )}

        {trip.givenAway.map(g => (
          <Card key={g.vehicleId} style={styles.card}>
            <Note
              text={`${g.number} is with ${g.toName} today${
                g.reason ? `: ${g.reason}` : ''
              }`}
              tone="blue"
              icon="bus"
            />
            <AppButton
              title="Take back"
              ghost
              disabled={busy}
              onPress={() =>
                sure(
                  `Take back ${g.number}?`,
                  `Today's ride comes back to you from ${g.toName}.`,
                  'Take back',
                  () =>
                    step.mutate({
                      send: () => tripApi.takeBack(g.vehicleId),
                      done: "Today's ride taken back",
                    }),
                )
              }
            />
          </Card>
        ))}

        {ask && (
          <AskWindow
            spec={ask}
            onClose={() => setAsk(null)}
            onDone={() => void after()}
          />
        )}
      </View>
    </FeatureGate>
  );
}

const styles = StyleSheet.create({
  all: { gap: 12 },
  view: { gap: 12 },
  card: { gap: 10, padding: 16 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  figures: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  figure: {
    width: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
  },
  figureText: { flex: 1, gap: 1 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    backgroundColor: '#e6eeff',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  route: { gap: 4 },
  stop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  stopNext: { backgroundColor: '#e6eeff' },
  rail: { width: 22, alignItems: 'center' },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#b3bdd3',
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotStart: { borderColor: '#047857' },
  dotEnd: { borderColor: '#5a6785' },
  dotNext: { borderColor: colors.link, backgroundColor: colors.link },
  line: {
    position: 'absolute',
    top: 22,
    height: 36,
    width: 2,
    backgroundColor: colors.border,
  },
});
