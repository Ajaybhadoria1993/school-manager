/** The driver's own trip (backend/src/main/transport/services/trip.service.ts). */
import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { tracker } from './tracker';

export interface TripRoute {
  name: string;
  from: string | null;
  to: string | null;
  morningStart: string | null;
  afternoonStart: string | null;
  stops: {
    name: string;
    pickupTime: string | null;
    dropTime: string | null;
  }[];
}

export interface TripVehicle {
  id: string;
  number: string;
  registrationNumber: string;
  routes: string[];
  plan: TripRoute[];
  /** The driver of this bus (the signed-in driver). */
  driver: { name: string; mobile: string };
  /** Children placed on its routes. */
  students: number;
  speedLimitKmph: number;
  /** Where the bus was last seen; null while it has never reported. */
  position: {
    lat: number;
    lng: number;
    speedKmph: number | null;
    heading: number | null;
    recordedAt: string;
    isLive: boolean;
  } | null;
  /** Set on a ride another driver passed to this one for today. */
  from: { name: string; reason: string } | null;
}

export interface MyTrip {
  isDriver: boolean;
  /** Why a driver has no vehicle to start, in words. */
  message: string | null;
  vehicles: TripVehicle[];
  /** Today's rides this driver passed to another driver. */
  givenAway: {
    vehicleId: string;
    number: string;
    toName: string;
    reason: string;
  }[];
  /** The drivers who can take a ride. */
  drivers: { id: string; name: string }[];
  running: {
    vehicleId: string;
    startedAt: string;
    paused: { since: string; reason: string } | null;
  } | null;
}

export const tripApi = {
  async mine(): Promise<MyTrip> {
    return unwrap<MyTrip>((await authedApi.get('/transport/my-trip')).data);
  },
  async start(vehicleId: string): Promise<void> {
    const res = await authedApi.post('/transport/my-trip/start', { vehicleId });
    const { key, vehicle } = unwrap<{
      key: string;
      vehicle: { number: string };
    }>(res.data);
    try {
      await tracker.start(
        `${ApiEndpoints.baseUrl}/transport/tracking/ping`,
        key,
        vehicle.number,
      );
    } catch (e) {
      // The school must not be told a trip runs when this phone sends nothing.
      await tripApi.end().catch(() => undefined);
      throw e;
    }
  },
  /** The phone stops sending first, so it stops even with no internet. */
  async end(): Promise<void> {
    await tracker.stop();
    await authedApi.post('/transport/my-trip/end');
  },
  /** The trip stays on (the bus is still seen where it stands); the school is told why. */
  async pause(reason: string): Promise<void> {
    await authedApi.post('/transport/my-trip/pause', { reason });
  },
  async resume(): Promise<void> {
    await authedApi.post('/transport/my-trip/resume');
  },
  /** `running`: the trip of this vehicle on this phone ends with it. */
  async handover(
    vehicleId: string,
    toDriverId: string,
    reason: string,
    running: boolean,
  ): Promise<void> {
    await authedApi.post('/transport/my-trip/handover', {
      vehicleId,
      toDriverId,
      reason,
    });
    if (running) {
      await tracker.stop();
    }
  },
  async takeBack(vehicleId: string): Promise<void> {
    await authedApi.post('/transport/my-trip/take-back', { vehicleId });
  },
};
