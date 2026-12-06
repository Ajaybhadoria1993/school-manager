/** Vehicles, drivers, routes and live tracking (Money and transport menu). */
import type { Tone } from '@/core/theme/theme';
import { ago, clock12, initialsOf } from '@/core/utils/dates';
import { dot, fullDay, plural, sentence } from '../format';
import { read } from '../http';
import type { PageDef } from '../types';

const STATUS_TABS = [
  { key: 'active', label: 'Active' },
  { key: 'inactive', label: 'Inactive' },
];

interface Paper {
  label: string;
  expiry: string | null;
  status: 'ok' | 'soon' | 'expired' | 'missing';
  daysLeft: number | null;
}

const PAPER_TONE: Record<Paper['status'], Tone> = {
  ok: 'green',
  soon: 'amber',
  expired: 'red',
  missing: 'grey',
};

const paperLine = (p: Paper): [string, string] => [
  p.label,
  p.expiry
    ? dot(
        fullDay(p.expiry),
        p.status === 'expired'
          ? 'expired'
          : p.status === 'soon'
          ? `${p.daysLeft} days left`
          : '',
      )
    : 'Not given',
];

interface Vehicle {
  id: string;
  number: string;
  registrationNumber: string;
  typeLabel: string;
  seats: number;
  model: string | null;
  isActive: boolean;
  trackingOn: boolean;
  papers: Paper[];
  routes: string[];
}

export const vehicles: PageDef = {
  title: 'Vehicles',
  area: 'transport',
  tabs: STATUS_TABS,
  search: 'Search vehicles',
  async load({ tab }) {
    const [list, summary] = await Promise.all([
      read<{ items: Vehicle[] }>('/transport/vehicles', { status: tab }),
      read<{
        vehicles: { total: number; seats: number };
        attentionCount: number;
      }>('/transport/summary'),
    ]);
    return {
      stats: [
        { value: summary.vehicles.total, label: 'Vehicles', tone: 'blue' },
        { value: summary.vehicles.seats, label: 'Seats', tone: 'green' },
        {
          value: summary.attentionCount,
          label: 'Papers to see',
          tone: 'amber',
        },
      ],
      sections: [
        {
          empty: 'No vehicles.',
          rows: list.items.map(v => {
            const worst =
              v.papers.find(p => p.status === 'expired') ??
              v.papers.find(p => p.status === 'soon');
            return {
              id: v.id,
              title: v.number,
              sub: dot(
                v.typeLabel,
                plural(v.seats, 'seat'),
                v.routes.join(', '),
              ),
              tag: worst
                ? worst.status === 'expired'
                  ? `${worst.label} expired`
                  : `${worst.label} soon`
                : undefined,
              tone: worst ? PAPER_TONE[worst.status] : 'green',
              details: [
                ['Registration', v.registrationNumber],
                ['Model', v.model ?? ''],
                ['Live tracking', v.trackingOn ? 'On' : ''],
                ...v.papers.map(paperLine),
              ].filter(([, x]) => x) as [string, string][],
            };
          }),
        },
      ],
    };
  },
};

interface Crew {
  id: string;
  name: string;
  role: 'driver' | 'attendant';
  mobile: string;
  emergencyMobile: string | null;
  licenseNumber: string | null;
  license: Paper | null;
  joiningDate: string | null;
  routes: string[];
}

export const drivers: PageDef = {
  title: 'Drivers',
  area: 'transport',
  tabs: STATUS_TABS,
  search: 'Search drivers',
  async load({ tab }) {
    const list = await read<{ items: Crew[] }>('/transport/drivers', {
      status: tab,
      role: 'all',
    });
    return {
      sections: [
        {
          empty: 'No drivers.',
          rows: list.items.map(c => ({
            id: c.id,
            title: c.name,
            lead: initialsOf(c.name),
            sub: dot(sentence(c.role), c.mobile, c.routes.join(', ')),
            tag:
              c.license && c.license.status !== 'ok'
                ? `Licence ${
                    c.license.status === 'expired' ? 'expired' : 'soon'
                  }`
                : undefined,
            tone: c.license ? PAPER_TONE[c.license.status] : 'grey',
            details: [
              ['Emergency mobile', c.emergencyMobile ?? ''],
              ['Licence no.', c.licenseNumber ?? ''],
              ...(c.license ? [paperLine(c.license)] : []),
              ['Joined', fullDay(c.joiningDate)],
            ].filter(([, x]) => x) as [string, string][],
          })),
        },
      ],
    };
  },
};

interface Route {
  id: string;
  name: string;
  vehicle: { number: string } | null;
  driver: { name: string; mobile: string } | null;
  attendant: { name: string } | null;
  morningStart: string | null;
  afternoonStart: string | null;
  stops: {
    name: string;
    pickupTime: string | null;
    dropTime: string | null;
    fee: number | null;
  }[];
  riders: number;
}

export const routes: PageDef = {
  title: 'Routes',
  area: 'transport',
  tabs: STATUS_TABS,
  search: 'Search routes',
  async load({ tab }) {
    const list = await read<{ items: Route[] }>('/transport/routes', {
      status: tab,
    });
    return {
      sections: [
        {
          empty: 'No routes.',
          rows: list.items.map(r => ({
            id: r.id,
            title: r.name,
            sub: dot(
              r.vehicle?.number ?? 'No vehicle',
              r.driver?.name ?? 'No driver',
              plural(r.stops.length, 'stop'),
            ),
            tag: plural(r.riders, 'rider'),
            tone: 'blue',
            details: [
              ['Attendant', r.attendant?.name ?? ''],
              ['Morning start', r.morningStart ? clock12(r.morningStart) : ''],
              [
                'Afternoon start',
                r.afternoonStart ? clock12(r.afternoonStart) : '',
              ],
              ...r.stops.map(
                s =>
                  [
                    s.name,
                    dot(
                      s.pickupTime ? `pick ${clock12(s.pickupTime)}` : '',
                      s.dropTime ? `drop ${clock12(s.dropTime)}` : '',
                    ),
                  ] as [string, string],
              ),
            ].filter(([, x]) => x) as [string, string][],
          })),
        },
      ],
    };
  },
};

interface Live {
  liveWithinSeconds: number;
  items: {
    vehicleId: string;
    number: string;
    routes: string[];
    driver: { name: string; mobile: string } | null;
    position: {
      lat: number;
      lng: number;
      speedKmph: number | null;
      recordedAt: string;
      ageSeconds: number;
    } | null;
  }[];
}

export const tracking: PageDef = {
  title: 'Live tracking',
  area: 'transport',
  async load() {
    const t = await read<Live>('/transport/tracking/live');
    const live = t.items.filter(
      v => v.position && v.position.ageSeconds <= t.liveWithinSeconds,
    ).length;
    return {
      note: 'Map view is on the website. Here: when each vehicle was last seen.',
      stats: [
        { value: live, label: 'Live now', tone: 'green' },
        { value: t.items.length, label: 'Vehicles', tone: 'blue' },
      ],
      sections: [
        {
          empty: 'No vehicle has live tracking.',
          rows: t.items.map(v => {
            const on =
              !!v.position && v.position.ageSeconds <= t.liveWithinSeconds;
            return {
              id: v.vehicleId,
              title: v.number,
              sub: dot(
                v.routes.join(', '),
                v.driver?.name,
                v.position
                  ? `seen ${ago(v.position.recordedAt)}`
                  : 'never reported',
              ),
              tag: on ? 'Live' : 'Offline',
              tone: on ? 'green' : 'grey',
              details: v.position
                ? ([
                    [
                      'Speed',
                      v.position.speedKmph != null
                        ? `${Math.round(v.position.speedKmph)} km/h`
                        : '',
                    ],
                    ['Driver mobile', v.driver?.mobile ?? ''],
                    [
                      'Position',
                      `${v.position.lat.toFixed(4)}, ${v.position.lng.toFixed(
                        4,
                      )}`,
                    ],
                  ].filter(([, x]) => x) as [string, string][])
                : [],
            };
          }),
        },
      ],
    };
  },
};
