/** The bus of a teacher or a staff member (same shapes as FrontEnd-React `types/transport.ts`). */
import type { Tone } from '@/core/theme/theme';

export type PersonKind = 'teacher' | 'staff';

/** The route a person rides (GET /staff/teachers/:id/bus, /staff/members/:id/bus). */
export interface PersonBus {
  routeId: string;
  routeName: string;
  vehicle: string | null;
}

export interface Crew {
  name: string;
  mobile: string;
}

export interface MyStop {
  name: string;
  pickupTime: string | null;
  dropTime: string | null;
}

/** The bus of whoever is signed in (GET /transport/my-bus). */
export interface MyBus {
  assigned: boolean;
  route?: {
    name: string;
    from: string | null;
    to: string | null;
    stops: MyStop[];
  };
  vehicle?: { number: string; registrationNumber: string } | null;
  driver?: Crew | null;
  attendant?: Crew | null;
  tracking?: {
    enabled: boolean;
    live: {
      lat: number;
      lng: number;
      speedKmph: number | null;
      ageSeconds: number;
    } | null;
    lastSeenSeconds: number | null;
    paused: { reason: string } | null;
  };
}

export function agoWords(seconds: number): string {
  if (seconds < 60) {
    return `${seconds} sec ago`;
  }
  if (seconds < 3600) {
    return `${Math.floor(seconds / 60)} min ago`;
  }
  if (seconds < 86_400) {
    return `${Math.floor(seconds / 3600)} h ago`;
  }
  return `${Math.floor(seconds / 86_400)} days ago`;
}

/** What the bus is doing, in words and a colour. */
export function busState(bus: MyBus): { tone: Tone; label: string; detail: string } {
  const t = bus.tracking;
  if (!t?.enabled) {
    return {
      tone: 'grey',
      label: 'Tracking off',
      detail: 'Live tracking is not on for this bus.',
    };
  }
  if (t.live && t.paused) {
    return { tone: 'amber', label: 'Bus stopped', detail: t.paused.reason };
  }
  if (t.live) {
    const updated = `Updated ${agoWords(t.live.ageSeconds)}`;
    return {
      tone: 'green',
      label: 'On the way',
      detail:
        t.live.speedKmph === null
          ? updated
          : `${Math.round(t.live.speedKmph)} km/h · ${updated}`,
    };
  }
  if (t.lastSeenSeconds === null) {
    return {
      tone: 'grey',
      label: 'Not started',
      detail: 'The driver has not started a trip yet.',
    };
  }
  return {
    tone: 'amber',
    label: 'Not running',
    detail: `Last seen ${agoWords(t.lastSeenSeconds)}.`,
  };
}
