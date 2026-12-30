/**
 * Inquiries, in four tabs (2026-12-08, owner: "simple student teacher staff or others"): the families who asked about admission (who came,
 * for which child, what was said last), and the teachers, staff and anyone else who came, kept so the school can call them later. The desk
 * adds them here (Add inquiry, as many as come); the school admin and the principal only read them.
 */
import { initialsOf } from '@/core/utils/dates';
import { dot, fullDay } from '../format';
import { read } from '../http';
import type { PageDef, PRow } from '../types';
import type { Tone } from '@/core/theme/theme';
import { resumeProblem, pickResume } from '@/core/device/resume';
import { askThenSend } from '@/features/accounts/confirmWhatsApp';
import { inquiryApi, THANKS } from '@/features/inquiries/api';
import { askFollowUp, askPersonChange } from '@/features/inquiries/asks';
import {
  isPersonKind,
  PERSON_TEXT,
  type PersonKind,
} from '@/features/inquiries/model';

type Status = 'new' | 'follow_up' | 'visited' | 'admitted' | 'not_interested';
type Kinds = Record<'student' | PersonKind, number>;

interface Inquiry {
  id: string;
  number: string;
  parentName: string;
  mobile: string;
  /** The children's names as one line, and their classes in the same order. */
  childName: string;
  className: string | null;
  children?: { id: string; name: string; className: string | null; admitted: boolean }[];
  session: string | null;
  sourceLabel: string;
  status: Status;
  statusLabel: string;
  nextFollowUp: string | null;
  overdue: boolean;
  followUpCount: number;
  lastTalk: { at: string; note: string } | null;
}

interface Person {
  id: string;
  kind: PersonKind;
  name: string;
  mobile: string;
  email: string | null;
  wants: string | null;
  notes: string | null;
  resume: { name: string } | null;
  createdAt: string;
}

interface Talk {
  at: string;
  by: string;
  note: string;
  statusLabel: string;
}

const TONE: Record<Status, Tone> = {
  new: 'blue',
  follow_up: 'amber',
  visited: 'green',
  admitted: 'green',
  not_interested: 'grey',
};

const closed = (i: Inquiry) =>
  i.status === 'admitted' || i.status === 'not_interested';
const DESK = { needs: ['inquiries.manage'] };

/** The thank-you on WhatsApp: asked once more, then it goes at once (docs/whatsapp.md). */
const thank = (id: string, name: string, mobile: string, person = false) => ({
  ...DESK,
  label: 'Send on WhatsApp',
  icon: 'send' as const,
  features: ['whatsapp'],
  run: () =>
    askThenSend(THANKS, name, mobile, () => inquiryApi.thank(id, person)),
});

/** "Aarav · Class 3 · Admitted": one child of the family, as their line in the opened row. */
const childLine = (c: NonNullable<Inquiry['children']>[number]) =>
  dot(c.name, c.className, c.admitted ? 'Admitted' : null);

const familyRow = (i: Inquiry): PRow => ({
  id: i.id,
  call: i.mobile,
  // One Admit for each child still to be admitted (2026-12-29).
  admit: closed(i)
    ? undefined
    : {
        inquiryId: i.id,
        children: (i.children ?? [])
          .filter(c => !c.admitted)
          .map(c => ({ id: c.id, name: c.name })),
      },
  actions: [
    {
      ...DESK,
      label: 'Add follow-up',
      icon: 'chat',
      ask: () => askFollowUp(i),
    },
    // Its own screen: the children are added and taken off there, as on the website.
    {
      ...DESK,
      label: 'Change',
      icon: 'pencil',
      go: { route: 'AddInquiry', params: { inquiryId: i.id } },
    },
    // A closed inquiry is not told "we will get back to you".
    ...(closed(i) ? [] : [thank(i.id, i.parentName, i.mobile)]),
  ],
  title: i.childName,
  lead: initialsOf(i.children?.[0]?.name ?? i.childName),
  sub: dot(i.className, i.parentName, i.mobile),
  tag: i.overdue ? 'Late' : i.statusLabel,
  tone: i.overdue ? 'red' : TONE[i.status],
  details: (
    [
      ['Number', i.number],
      ['Parent who came', dot(i.parentName, i.mobile)],
      ...((i.children?.length ?? 0) > 1
        ? i.children!.map((c, n) => [`Child ${n + 1}`, childLine(c)])
        : [['Class asked', dot(i.className, i.session)]]),
      ...((i.children?.length ?? 0) > 1 && i.session ? [['Session', i.session]] : []),
      ['Heard from', i.sourceLabel],
      ['Next follow-up', i.nextFollowUp ? fullDay(i.nextFollowUp) : ''],
      [
        'Last talk',
        i.lastTalk ? `${i.lastTalk.note} (${fullDay(i.lastTalk.at)})` : '',
      ],
    ] as [string, string][]
  ).filter(([, v]) => v),
  // Every talk with the family, read when the row is opened.
  lazy: i.followUpCount
    ? {
        key: `inquiry-${i.id}-${i.followUpCount}`,
        load: async () => {
          const one = await read<{ followUps: Talk[] }>(`/inquiries/${i.id}`);
          return one.followUps.map(
            t =>
              [
                `${fullDay(t.at)} · ${t.by}`,
                `${t.note} (${t.statusLabel})`,
              ] as [string, string],
          );
        },
      }
    : undefined,
});

/** A resume from the phone's files: the first, or a new one in its place, any time. */
async function addResume(p: Person): Promise<string> {
  const file = await pickResume();
  if (!file) {
    return '';
  }
  const wrong = resumeProblem(file);
  if (wrong) {
    throw new Error(wrong);
  }
  await inquiryApi.saveResume(p.id, file);
  return 'Resume saved';
}

const personRow = (p: Person): PRow => ({
  id: p.id,
  call: p.mobile,
  actions: [
    p.resume
      ? {
          label: 'Open resume',
          icon: 'file',
          needs: ['inquiries.view'],
          run: async () => {
            await inquiryApi.openResume(p.id);
            return 'Resume opened';
          },
        }
      : {
          ...DESK,
          label: 'Add resume',
          features: ['documentUpload'],
          icon: 'file',
          run: () => addResume(p),
        },
    ...(p.resume
      ? [
          {
            ...DESK,
            label: 'Replace resume',
            features: ['documentUpload' as const],
            icon: 'file' as const,
            run: () => addResume(p),
          },
        ]
      : []),
    {
      ...DESK,
      label: 'Change',
      icon: 'pencil',
      ask: () => askPersonChange(p.kind, p),
    },
    thank(p.id, p.name, p.mobile, true),
  ],
  title: p.name,
  lead: initialsOf(p.name),
  sub: dot(p.wants, p.mobile),
  tag: p.resume ? 'Resume' : undefined,
  tone: p.resume ? 'green' : undefined,
  details: (
    [
      ['Mobile', p.mobile],
      [PERSON_TEXT[p.kind].wants, p.wants ?? ''],
      ['Email', p.email ?? ''],
      ['Came on', fullDay(p.createdAt)],
      ['Resume', p.resume ? p.resume.name : ''],
      ['Note', p.notes ?? ''],
    ] as [string, string][]
  ).filter(([, v]) => v),
});

const statsOf = (k: Kinds) => [
  { value: k.student, label: 'Student', tone: 'blue' as Tone },
  { value: k.teacher, label: 'Teacher', tone: 'green' as Tone },
  { value: k.staff, label: 'Staff', tone: 'amber' as Tone },
  { value: k.other, label: 'Others', tone: 'grey' as Tone },
];

export const inquiries: PageDef = {
  title: 'Inquiries',
  area: 'inquiries',
  tabs: [
    { key: 'student', label: 'Student' },
    { key: 'teacher', label: 'Teacher' },
    { key: 'staff', label: 'Staff' },
    { key: 'other', label: 'Others' },
  ],
  search: 'Search by name or mobile',
  serverSearch: true,
  range: { start: 'all', noFuture: true },
  action: ({ tab }) => ({
    label: 'Add inquiry',
    icon: 'plus',
    needs: ['inquiries.manage'],
    route: 'AddInquiry',
    params: isPersonKind(tab) ? { kind: tab } : undefined,
  }),
  async load({ tab, page, from, to, search }) {
    const asked = { from, to, search, page, limit: 30 };
    const none = search || from ? 'Nothing matches.' : null;
    if (isPersonKind(tab)) {
      const r = await read<{
        items: Person[];
        hasMore: boolean;
        counts: Kinds;
      }>('/inquiries/people', { kind: tab, ...asked });
      return {
        stats: statsOf(r.counts),
        hasMore: r.hasMore,
        sections: [
          {
            empty:
              none ??
              `No ${PERSON_TEXT[tab].tab.toLowerCase()} inquiry yet.`,
            rows: r.items.map(personRow),
          },
        ],
      };
    }
    const r = await read<{
      items: Inquiry[];
      hasMore: boolean;
      counts: { kinds: Kinds };
    }>('/inquiries', asked);
    return {
      stats: statsOf(r.counts.kinds),
      hasMore: r.hasMore,
      sections: [{ empty: none ?? 'No inquiry yet.', rows: r.items.map(familyRow) }],
    };
  },
};
