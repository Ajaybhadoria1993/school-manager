/**
 * The phone's side of a trip: the Android service (TripService.kt) that sends the position with the screen off. On a phone without it
 * (iPhone) `supported` is false and the card says so.
 */
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export interface TripStatus {
  running: boolean;
  /** Positions the school has taken since the trip began. */
  sent: number;
  /** Milliseconds since 1970; 0 before the first one. */
  lastSentAt: number;
  speedKmph: number | null;
  /** Why positions are not getting through, or why the trip stopped. */
  problem: string | null;
}

interface NativeTrip {
  start(url: string, key: string, vehicle: string): Promise<void>;
  stop(): Promise<void>;
  status(): Promise<TripStatus>;
  locationOn(): Promise<boolean>;
  openBatterySettings(): Promise<void>;
}

const native = () => NativeModules.TripTracker as NativeTrip | undefined;

export const tracker = {
  get supported() {
    return !!native();
  },
  /** Asks for what a trip needs; the words of what is missing, or null when it can start. */
  async missing(): Promise<string | null> {
    if (Platform.OS === 'android') {
      const location = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
      if (location !== PermissionsAndroid.RESULTS.GRANTED) {
        return 'Allow location (precise) for this app, then start the trip.';
      }
      if (Number(Platform.Version) >= 33) {
        // Only for the "Trip running" notice; the trip runs either way.
        await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
      }
    }
    return (await native()?.locationOn())
      ? null
      : 'Turn on Location on this phone, then start the trip.';
  },
  start: (url: string, key: string, vehicle: string) =>
    native()!.start(url, key, vehicle),
  /** Stops sharing; safe when nothing is running or on a phone without the service. */
  async stop() {
    await native()?.stop();
  },
  status: async (): Promise<TripStatus | null> =>
    (await native()?.status()) ?? null,
  openBatterySettings: () => native()?.openBatterySettings(),
};
