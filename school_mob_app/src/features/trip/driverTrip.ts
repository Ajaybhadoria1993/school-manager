/** A driver's trip in words (the same rules as the website's utils/driverTrip.ts): which stop is next, minutes to the school, how a wait reads. */
import type { TripRoute } from './api';

/** Minutes since midnight of a "HH:MM" (24 hours) time; null when there is none. */
export function minutesOf(time: string | null | undefined): number | null {
  if (!time) {
    return null;
  }
  const [h, m] = time.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

/** When the bus is due at a stop: the pick-up time, or the drop time when the stop has no pick-up. */
const dueAt = (s: TripRoute['stops'][number]) => s.pickupTime ?? s.dropTime;

export interface TimelineStop {
  name: string;
  time: string | null;
  kind: 'start' | 'stop' | 'end';
  /** The first stop the bus has not reached by its time. */
  next: boolean;
}

export function timeline(route: TripRoute, nowMinutes: number): TimelineStop[] {
  const next = route.stops.findIndex(s => (minutesOf(dueAt(s)) ?? -1) > nowMinutes);
  return route.stops.map((s, i) => ({
    name: s.name,
    time: dueAt(s),
    kind: i === 0 ? 'start' : i === route.stops.length - 1 ? 'end' : 'stop',
    next: i === next,
  }));
}

/** Minutes until the bus is due at the last stop (the school); null when it has no time or it has passed. */
export function etaMinutes(route: TripRoute, nowMinutes: number): number | null {
  const last = route.stops[route.stops.length - 1];
  const at = last ? minutesOf(dueAt(last)) : null;
  return at != null && at > nowMinutes ? at - nowMinutes : null;
}

/** The route to show now: the first one with a stop still ahead, else the first. */
export function pickRoute(plan: TripRoute[], nowMinutes: number): TripRoute | null {
  return plan.find(r => timeline(r, nowMinutes).some(s => s.next)) ?? plan[0] ?? null;
}

/** "~45 min", "~1 hr 5 min". */
export function inWords(minutes: number): string {
  if (minutes < 60) {
    return `~${minutes} min`;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `~${h} hr ${m} min` : `~${h} hr`;
}

/** How long ago, short: "5 sec", "3 min", "2 hr". */
export function agoShort(seconds: number): string {
  if (seconds < 60) {
    return `${seconds} sec`;
  }
  if (seconds < 3600) {
    return `${Math.floor(seconds / 60)} min`;
  }
  return `${Math.floor(seconds / 3600)} hr`;
}
