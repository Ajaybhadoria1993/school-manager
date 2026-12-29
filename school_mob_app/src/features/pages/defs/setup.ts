/** Permissions, subscription and settings (School setup menu and Account). */
import { useSession } from '@/core/session/sessionStore';
import { dot, fullDay, plural, rupees, sentence } from '../format';
import { read } from '../http';
import { ownText, type OwnAnswer } from '../ownFields';
import type { PageDef } from '../types';
import { changePhoto, myPhotoApi } from '@/features/students/photoChange';

interface Overview {
  groups: {
    key: string;
    label: string;
    items: { key: string; label: string }[];
  }[];
  profiles: {
    key: string;
    label: string;
    kind: string;
    permissions: string[];
    isDefault: boolean;
    people?: number;
  }[];
}

const KIND: Record<string, string> = {
  staff: 'Staff',
  teacher: 'Teacher',
  class_teacher: 'Class teacher',
  parent: 'Parent',
};

export const permissions: PageDef = {
  title: 'Permissions',
  area: 'staff',
  async load() {
    const o = await read<Overview>('/permissions');
    const name = new Map(
      o.groups.flatMap(g => g.items.map(i => [i.key, i.label] as const)),
    );
    return {
      note: 'What each kind of person may do. Change it on the website.',
      sections: [
        {
          empty: 'No profile.',
          rows: o.profiles
            .filter(p => p.kind !== 'parent')
            .map(p => ({
              id: p.key,
              title: p.label,
              sub: dot(
                KIND[p.kind] ?? sentence(p.kind),
                p.people != null ? plural(p.people, 'person', 'people') : '',
              ),
              tag: plural(p.permissions.length, 'permission'),
              tone: 'blue',
              details: p.permissions.map(
                k => [name.get(k) ?? k, 'Yes'] as [string, string],
              ),
            })),
        },
      ],
    };
  },
};

interface Subscription {
  students: number;
  priceSet: boolean;
  rate: number | null;
  monthly: number | null;
  yearly: number | null;
  state: 'free' | 'paid' | 'due';
  freeTill: string;
  paidTill: string | null;
  validTill: string;
  daysLeft: number;
  payments: {
    id: string;
    number: string;
    cycle: string;
    amount: number;
    status: string;
    paidOn: string | null;
    from: string | null;
    to: string | null;
  }[];
}

export const subscription: PageDef = {
  title: 'Subscription',
  area: 'subscription',
  async load() {
    const s = await read<Subscription>('/subscription');
    return {
      note: `Plan: ${
        s.state === 'free'
          ? 'Free period'
          : s.state === 'paid'
          ? 'Paid'
          : 'Payment due'
      } · valid till ${fullDay(s.validTill)}. Pay on the website.`,
      stats: [
        { value: s.students, label: 'Students', tone: 'blue' },
        {
          value: s.monthly != null ? rupees(s.monthly) : '—',
          label: 'Per month',
          tone: 'green',
        },
        {
          value: s.daysLeft,
          label: 'Days left',
          tone: s.daysLeft < 8 ? 'red' : 'amber',
        },
      ],
      sections: [
        {
          title: 'Payments',
          empty: 'No payment yet.',
          rows: s.payments.map(p => ({
            id: p.id,
            title: `${rupees(p.amount)} · ${sentence(p.cycle)}`,
            sub: dot(
              p.number,
              p.from && p.to ? `${fullDay(p.from)} – ${fullDay(p.to)}` : '',
            ),
            tag: p.status === 'paid' ? 'Paid' : 'Not paid',
            tone: p.status === 'paid' ? 'green' : 'amber',
            paper:
              p.status === 'paid'
                ? { kind: 'subscription-receipt' as const, id: p.id }
                : undefined,
          })),
        },
      ],
    };
  },
};

interface Profile {
  name: string;
  email: string | null;
  username: string | null;
  roleLabel: string | null;
  mobile: string | null;
  designation: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  qualification: string | null;
  address: {
    line1: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
  };
  job: {
    employeeCode: string | null;
    designation: string | null;
    joiningDate: string | null;
  } | null;
  /** The school's own fields it asks of them (a teacher or a staff member). */
  ownFields?: { key: string; label: string; type: string; value: OwnAnswer }[];
}

/** Whether the signed-in person has a photo now (for the button's Remove). */
let hasMyPhoto = false;

export const settings: PageDef = {
  title: 'Settings',
  area: 'profile',
  // Their own photo (the website's Settings > Personal details): saved as soon as it is chosen (2026-12-28).
  action: () => ({
    label: 'My photo',
    icon: 'camera',
    needs: [],
    anyone: true,
    run: () => changePhoto('you', hasMyPhoto, myPhotoApi),
  }),
  async load() {
    const [p, photo] = await Promise.all([
      read<Profile>('/profile'),
      myPhotoApi.read().catch(() => null),
    ]);
    hasMyPhoto = !!photo;
    const tenant = useSession.getState().tenant;
    const a = p.address;
    const mine = (
      [
        ['Name', p.name],
        ['Role', p.roleLabel ?? ''],
        ['Email', p.email ?? p.username ?? ''],
        ['Mobile', p.mobile ?? ''],
        ['Gender', p.gender ?? ''],
        ['Date of birth', fullDay(p.dateOfBirth)],
        ['Qualification', p.qualification ?? ''],
        ['Address', dot(a.line1, a.city, a.state, a.pincode)],
        ['Employee code', p.job?.employeeCode ?? ''],
        ['Designation', p.job?.designation ?? p.designation ?? ''],
        ['Joined', fullDay(p.job?.joiningDate)],
      ] as [string, string][]
    ).filter(([, v]) => v);
    for (const f of p.ownFields ?? []) {
      mine.push([f.label, ownText(f.type, f.value)]);
    }
    return {
      note: 'To change your details, use the website.',
      sections: [
        {
          title: 'School',
          rows: tenant
            ? [
                {
                  id: 'school',
                  title: tenant.name,
                  sub: tenant.mediums?.length
                    ? tenant.mediums.map(m => m.label).join(' · ')
                    : undefined,
                  tag: tenant.isActive ? 'Active' : 'Off',
                  tone: tenant.isActive ? 'green' : 'red',
                },
              ]
            : [],
        },
        {
          title: 'My details',
          rows: [
            {
              id: 'photo',
              title: p.name,
              sub: photo ? 'Your photo' : 'No photo yet',
              lead: p.name.slice(0, 1).toUpperCase(),
              photo,
            },
            ...mine.map(([label, value]) => ({
              id: label,
              title: label,
              sub: value,
            })),
          ],
        },
      ],
    };
  },
};
