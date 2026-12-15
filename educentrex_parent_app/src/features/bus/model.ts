/** What the bus is doing, in words and a colour, from what the school's server says. */
import type { Tone } from '@/core/theme/theme';
import type { ChildBus } from '../child/types';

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

export function busState(bus: ChildBus): {
  tone: Tone;
  label: string;
  detail: string;
} {
  const t = bus.tracking;
  if (!t?.enabled) {
    return {
      tone: 'grey',
      label: 'Tracking off',
      detail: 'The school has not turned on live tracking for this bus.',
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
