/**
 * The driver's panel on their home: the bus and route the school gave them, Start / Pause / Resume / End trip (each asked once more), and
 * passing today's ride to another driver with the reason. While a trip runs the phone shares its position with the school, also with the
 * screen off; the school and the parents of the children on the route see the bus on their map.
 */
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors } from '@/core/theme/theme';
import { clock12 } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AskWindow, type AskSpec } from '@/shared/ui/AskWindow';
import { Card, Note, Pill } from '@/shared/ui/kit';
import { showToast } from '@/shared/ui/toast';
import { tripApi, type TripRoute, type TripVehicle } from '../api';
import { tracker, type TripStatus } from '../tracker';

/** How often the card asks the phone's service how it is doing. */
const LOOK_EVERY_MS = 3000;
/** How often it asks the school: a ride may have been passed to this driver. */
const READ_EVERY_MS = 30_000;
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
  const ago =
    seconds < 60 ? `${seconds} sec` : `${Math.floor(seconds / 60)} min`;
  const speed =
    status.speedKmph != null ? ` · ${Math.round(status.speedKmph)} km/h` : '';
  return `Sent ${ago} ago${speed}`;
};

/** The "are you sure" box before a step of the trip. */
const sure = (title: string, message: string, yes: string, run: () => void) =>
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: yes, onPress: run },
  ]);

function Route({ route }: { route: TripRoute }) {
  const starts = [
    route.morningStart && `Morning ${clock12(route.morningStart)}`,
    route.afternoonStart && `Afternoon ${clock12(route.afternoonStart)}`,
  ].filter(Boolean);
  return (
    <View style={styles.route}>
      <AppText size={12.5} weight={700}>
        {[route.name, ...starts].join(' · ')}
      </AppText>
      {route.stops.map((s, i) => (
        <AppText key={`${i}-${s.name}`} size={12.5} color={colors.muted}>
          {[
            `${i + 1}. ${s.name}`,
            s.pickupTime && `pick up ${clock12(s.pickupTime)}`,
            s.dropTime && `drop ${clock12(s.dropTime)}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </AppText>
      ))}
    </View>
  );
}

/** The bus the school gave this driver, and its route with the stops. */
function Bus({ vehicle }: { vehicle: TripVehicle }) {
  const [open, setOpen] = useState(false);
  const stops = vehicle.plan.reduce((n, r) => n + r.stops.length, 0);
  return (
    <View style={styles.bus}>
      <AppText size={13} color={colors.muted}>
        {[
          vehicle.number,
          vehicle.registrationNumber,
          vehicle.routes.join(', '),
        ]
          .filter(Boolean)
          .join(' · ')}
      </AppText>
      {vehicle.from ? (
        <Note
          text={`${vehicle.from.name} gave you today's ride: ${vehicle.from.reason}`}
          tone="blue"
          icon="bus"
        />
      ) : null}
      {stops > 0 && (
        <Pressable
          onPress={() => setOpen(v => !v)}
          accessibilityRole="button"
          hitSlop={8}
        >
          <AppText size={12.5} weight={700} color={colors.link}>
            {open ? 'Hide route' : `Show route (${stops} stops)`}
          </AppText>
        </Pressable>
      )}
      {open && vehicle.plan.map(r => <Route key={r.name} route={r} />)}
    </View>
  );
}

export function MyTripCard() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['my-trip'],
    queryFn: tripApi.mine,
    refetchInterval: q => (q.state.data?.isDriver ? READ_EVERY_MS : false),
  });
  const phone = usePhone();
  const running = !!phone.status?.running;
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

  const trip = query.data;
  if (!trip?.isDriver) {
    return null;
  }
  const busy = start.isPending || end.isPending || step.isPending;
  const paused = running ? trip.running?.paused ?? null : null;
  const onRoad = trip.vehicles.find(v => v.id === trip.running?.vehicleId);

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
        { key: 'reason', label: 'Reason', kind: 'text', max: 200, long: true },
      ],
      check: v => ({
        driver: v.text.driver ? undefined : 'Choose the driver',
        reason: v.text.reason?.trim() ? undefined : 'Write the reason',
      }),
      send: v =>
        tripApi.handover(
          vehicle.id,
          v.text.driver,
          v.text.reason.trim(),
          onThisPhone,
        ),
      done: "Today's ride given",
      save: 'Give ride',
    });
  };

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
    <Card style={styles.card}>
      <View style={styles.head}>
        <AppText size={16} weight={800} accessibilityRole="header">
          My trip
        </AppText>
        <Pill
          text={paused ? 'Paused' : running ? 'Trip running' : 'Not started'}
          tone={paused ? 'amber' : running ? 'green' : 'grey'}
        />
      </View>

      {!tracker.supported ? (
        <Note text="Start the trip on an Android phone." tone="amber" icon="bus" />
      ) : running ? (
        <>
          {onRoad ? <Bus vehicle={onRoad} /> : null}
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
          {onRoad ? give(onRoad) : null}
          <AppText size={12} color={colors.muted}>
            You can lock the phone or use other apps: your location is still
            shared. Press End trip when you are done.
          </AppText>
          <AppButton
            title="Battery settings"
            ghost
            onPress={() => void tracker.openBatterySettings()}
          />
        </>
      ) : (
        <>
          {/* Why the last trip stopped by itself, or that the school still counts one this phone is not sending. */}
          {phone.status?.problem ? (
            <Note text={phone.status.problem} tone="red" icon="bus" />
          ) : trip.running ? (
            <Note
              text="A trip is open but this phone is not sharing. Start it again."
              tone="amber"
              icon="bus"
            />
          ) : null}
          {trip.message ? (
            <Note text={trip.message} tone="amber" icon="bus" />
          ) : null}
          {trip.vehicles.map(v => (
            <View key={v.id} style={styles.bus}>
              <Bus vehicle={v} />
              <AppButton
                title={
                  trip.vehicles.length > 1
                    ? `Start trip: ${v.number}`
                    : 'Start trip'
                }
                icon="bus"
                loading={start.isPending && start.variables?.id === v.id}
                disabled={busy}
                onPress={() =>
                  sure(
                    `Start the trip of ${v.number}?`,
                    'The school and the parents on this route will see where the bus is.',
                    'Start trip',
                    () => start.mutate(v),
                  )
                }
              />
              {give(v)}
            </View>
          ))}
        </>
      )}

      {trip.givenAway.map(g => (
        <View key={g.vehicleId} style={styles.bus}>
          <Note
            text={`${g.number} is with ${g.toName} today: ${g.reason}`}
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
        </View>
      ))}

      {ask && (
        <AskWindow
          spec={ask}
          onClose={() => setAsk(null)}
          onDone={() => void after()}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 16 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bus: { gap: 8 },
  route: { gap: 3 },
});
