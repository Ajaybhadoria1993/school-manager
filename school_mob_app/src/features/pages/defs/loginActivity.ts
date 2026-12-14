/** Login activity (docs/login-activity.md): who of the teachers and staff signed in, and how long they used the software. */
import type { Tone } from '@/core/theme/theme';
import {
  addDays,
  clock12,
  initialsOf,
  shortDay,
  todayInIndia,
} from '@/core/utils/dates';
import { MONTH_NAMES } from '@/core/utils/dateRange';
import type { Bar } from '@/shared/ui/BarChart';
import { dot, plural } from '../format';
import { read } from '../http';
import type { PageDef, PChart, PLines, PRow } from '../types';

interface Person {
  id: string;
  userId: string | null;
  name: string;
  role: string;
  isTeacher: boolean;
  isStaff: boolean;
  login: 'none' | 'pending' | 'ready' | 'off';
  online: boolean;
  lastSeenAt: string | null;
  lastLoginAt: string | null;
  minutes: number;
  days: number;
}

interface Day {
  day: string;
  firstAt: string;
  lastAt: string;
  minutes: number;
  logins: { at: string; platform: 'web' | 'app' }[];
}

/** "3:45 PM", in India. */
function timeOf(iso: string): string {
  const at = new Date(Date.parse(iso) + 330 * 60_000);
  return clock12(`${at.getUTCHours()}:${at.getUTCMinutes()}`);
}

const momentOf = (iso: string) =>
  `${shortDay(todayInIndia(new Date(iso)))}, ${timeOf(iso)}`;

/** "45 min", "2 h 15 min"; nothing for none. */
function usedFor(minutes: number): string {
  if (minutes <= 0) {
    return '';
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0
    ? `${rest} min`
    : rest === 0
    ? `${hours} h`
    : `${hours} h ${rest} min`;
}

const barOf = (
  key: string,
  label: string,
  tick: string,
  value: number,
): Bar => ({ key, label, tick, value, text: usedFor(value) || '0 min' });

const hourName = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}`;

/** The school day (7 AM to 8 PM), stretched to any hour outside it that was used. */
function timeOfDay(hours: number[]): PChart {
  const used = hours.flatMap((minutes, h) => (minutes > 0 ? [h] : []));
  const first = Math.min(7, ...used);
  const last = Math.max(19, ...used);
  const bars = Array.from({ length: last - first + 1 }, (_, i) => {
    const h = first + i;
    return barOf(
      String(h),
      `${hourName(h)} to ${hourName((h + 1) % 24)}`,
      hourName(h),
      hours[h] ?? 0,
    );
  });
  return { title: 'Time of day', bars };
}

/** A bar for each day; past two months, a bar for each month. */
function dayByDay(days: { day: string; minutes: number }[]): PChart {
  if (days.length <= 62) {
    return {
      title: 'Day by day',
      bars: days.map(d =>
        barOf(d.day, shortDay(d.day), shortDay(d.day), d.minutes),
      ),
    };
  }
  const months = new Map<string, number>();
  for (const d of days) {
    const month = d.day.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + d.minutes);
  }
  return {
    title: 'Day by day',
    bars: [...months].map(([month, minutes]) => {
      const name = MONTH_NAMES[Number(month.slice(5, 7)) - 1];
      return barOf(
        month,
        `${name} ${month.slice(0, 4)}`,
        name.slice(0, 3),
        minutes,
      );
    }),
  };
}

const NO_LOGIN = {
  none: 'No login',
  pending: 'Invite not opened',
  off: 'Login off',
};

/** One person's last 30 days: the charts, then each day used. */
async function daysOf(userId: string) {
  const to = todayInIndia();
  const { days, hours } = await read<{ days: Day[]; hours: number[] }>(
    `/login-activity/${userId}`,
    { from: addDays(to, -29), to },
  );
  const minutesOn = new Map(days.map(d => [d.day, d.minutes]));
  // A day with no use stands empty, so the gaps show.
  const month = Array.from({ length: 30 }, (_, i) => addDays(to, i - 29)).map(
    day => ({ day, minutes: minutesOn.get(day) ?? 0 }),
  );
  const lines: PLines = days.map(d => {
    const signedIn = d.logins
      .map(l => `${timeOf(l.at)} (${l.platform === 'app' ? 'App' : 'Web'})`)
      .join(', ');
    return [
      shortDay(d.day),
      [
        dot(`${timeOf(d.firstAt)} to ${timeOf(d.lastAt)}`, usedFor(d.minutes)),
        signedIn ? `Signed in ${signedIn}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    ];
  });
  return { lines, charts: [dayByDay(month), timeOfDay(hours)] };
}

function rowOf(p: Person, longest: number): PRow {
  const used = usedFor(p.minutes);
  const [tag, tone]: [string, Tone] = p.online
    ? ['Online', 'green']
    : p.login !== 'ready'
    ? [NO_LOGIN[p.login], 'amber']
    : used
    ? [used, 'blue']
    : ['Not used', 'amber'];
  const userId = p.userId;
  return {
    id: p.id,
    title: p.name,
    lead: initialsOf(p.name),
    sub: dot(
      p.role,
      p.lastSeenAt ? `Last seen ${momentOf(p.lastSeenAt)}` : 'Never used',
    ),
    tag,
    tone,
    bar: p.minutes / longest,
    details: [
      ['Active time', used || '—'],
      ['Days used', String(p.days)],
      ['Last login', p.lastLoginAt ? momentOf(p.lastLoginAt) : '—'],
    ],
    lazy: userId
      ? { key: `login-activity:${userId}`, load: () => daysOf(userId) }
      : undefined,
  };
}

type Group = 'all' | 'teachers' | 'staff';

function sorted(people: Person[], by: string): Person[] {
  const seen = (a: Person, b: Person) =>
    (b.lastSeenAt ?? '').localeCompare(a.lastSeenAt ?? '');
  const name = (a: Person, b: Person) => a.name.localeCompare(b.name);
  return [...people].sort((a, b) =>
    by === 'name'
      ? name(a, b)
      : by === 'seen'
      ? seen(a, b) || name(a, b)
      : by === 'least'
      ? a.minutes - b.minutes || name(a, b)
      : b.minutes - a.minutes || seen(a, b) || name(a, b),
  );
}

export const loginActivity: PageDef = {
  title: 'Login activity',
  area: 'login-activity',
  tabs: [
    { key: 'all', label: 'All' },
    { key: 'teachers', label: 'Teachers' },
    { key: 'staff', label: 'Staff' },
  ],
  range: { start: 'day', noFuture: true },
  search: 'Search by name or role',
  picks: () => [
    {
      key: 'sort',
      all: 'Name A to Z',
      load: async () => [
        { id: 'most', name: 'Most active first' },
        { id: 'least', name: 'Least active first' },
        { id: 'seen', name: 'Last seen first' },
      ],
    },
  ],
  async load({ tab, from, to, picked }) {
    const list = await read<{
      people: Person[];
      hours: Record<Group, number[]>;
      trend: ({ day: string } & Record<Group, { minutes: number }>)[];
    }>('/login-activity', { from, to });
    const group: Group =
      tab === 'teachers' || tab === 'staff' ? tab : 'all';
    const people = list.people.filter(p =>
      group === 'teachers' ? p.isTeacher : group === 'staff' ? p.isStaff : true,
    );
    const used = people.filter(p => p.days > 0).length;
    const total = people.reduce((sum, p) => sum + p.minutes, 0);
    const longest = Math.max(1, ...people.map(p => p.minutes));
    const rows = sorted(people, picked.sort ?? 'name').map(p =>
      rowOf(p, longest),
    );
    return {
      stats: [
        {
          label: 'Online now',
          value: people.filter(p => p.online).length,
          tone: 'green',
        },
        {
          label: 'Used the software',
          value: `${used} of ${people.length}`,
          tone: 'blue',
        },
        {
          label: 'Did not use it',
          value: people.length - used,
          tone: 'amber',
        },
        {
          label: 'Average time',
          value: usedFor(used ? Math.round(total / used) : 0) || '—',
          tone: 'violet',
        },
      ],
      charts: [
        ...(from !== to
          ? [
              dayByDay(
                list.trend.map(d => ({ day: d.day, minutes: d[group].minutes })),
              ),
            ]
          : []),
        timeOfDay(list.hours[group]),
      ],
      sections: [
        {
          title: plural(rows.length, 'person', 'people'),
          rows,
          empty: 'No teachers or staff yet.',
        },
      ],
    };
  },
};
