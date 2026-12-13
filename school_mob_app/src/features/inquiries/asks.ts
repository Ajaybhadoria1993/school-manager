/**
 * What the front desk does with an inquiry on the phone (2026-12-12), as on the website: write down a talk with the family and the next day to
 * ring, change what was written, and change a teacher, staff member or other person who came. The checks are the Add screens' own (model.ts).
 */
import { authedApi } from '@/core/network/apiClient';
import { read } from '@/features/pages/http';
import type { AskField, AskSpec } from '@/shared/ui/AskWindow';
import { inquiryApi } from './api';
import {
  addDays,
  check,
  CHILD_GENDERS,
  checkPerson,
  emptyInquiry,
  emptyPerson,
  PERSON_TEXT,
  personInput,
  SOURCES,
  todayInIndia,
  toInput,
  type InquiryValues,
  type PersonKind,
  type PersonValues,
} from './model';

export type InquiryStatus =
  | 'new'
  | 'follow_up'
  | 'visited'
  | 'admitted'
  | 'not_interested';

const STATUSES = [
  { id: 'new', label: 'New' },
  { id: 'follow_up', label: 'Follow-up' },
  { id: 'visited', label: 'Visited' },
  { id: 'admitted', label: 'Admitted' },
  { id: 'not_interested', label: 'Not interested' },
];
const closed = (status: string) =>
  status === 'admitted' || status === 'not_interested';

/** One talk with the family: what was said, where it stands now and when to ring again (none once it is closed). */
export const askFollowUp = (i: {
  id: string;
  childName: string;
  status: InquiryStatus;
  nextFollowUp: string | null;
}): AskSpec => ({
  title: `Follow-up: ${i.childName}`,
  start: {
    note: '',
    status: i.status === 'new' ? 'follow_up' : i.status,
    nextFollowUp: i.nextFollowUp ?? '',
  },
  fields: v => [
    { key: 'note', label: 'What was said', kind: 'text', long: true, max: 500 },
    { key: 'status', label: 'Now', kind: 'choice', options: STATUSES },
    ...(closed(v.text.status)
      ? []
      : [
          {
            key: 'nextFollowUp',
            label: 'Ring them again on',
            kind: 'date',
          } as AskField,
        ]),
  ],
  check: ({ text }) => ({
    note: text.note.trim() ? undefined : 'Write what was said',
    nextFollowUp:
      !closed(text.status) &&
      text.nextFollowUp &&
      text.nextFollowUp !== (i.nextFollowUp ?? '') &&
      text.nextFollowUp < todayInIndia()
        ? 'The follow-up day cannot be before today'
        : undefined,
  }),
  send: ({ text }) =>
    authedApi.post(`/inquiries/${i.id}/follow-ups`, {
      note: text.note.trim(),
      status: text.status,
      // A day that was already there is not sent again (it may be past, and the server takes no past day).
      ...(closed(text.status) || text.nextFollowUp === (i.nextFollowUp ?? '')
        ? {}
        : { nextFollowUp: text.nextFollowUp || null }),
    }),
  save: 'Save follow-up',
  done: 'Follow-up saved',
});

export type FullInquiry = {
  [K in keyof InquiryValues]: string | null;
} & { id: string; className: string | null };

const valuesOf = (i: FullInquiry): InquiryValues => {
  const out = emptyInquiry();
  for (const key of Object.keys(out) as (keyof InquiryValues)[]) {
    out[key] = i[key] ?? '';
  }
  return out;
};

/** Only the boxes that changed are sent; one that was emptied is sent as null. */
function changesOf<T extends object>(first: T, sent: Record<string, string>) {
  const out: Record<string, string | null> = {};
  for (const [key, was] of Object.entries(first)) {
    const now = sent[key] ?? '';
    if (now !== was) {
      out[key] = now || null;
    }
  }
  return out;
}

export async function askInquiryChange(id: string): Promise<AskSpec> {
  const [inquiry, classes] = await Promise.all([
    read<FullInquiry>(`/inquiries/${id}`),
    inquiryApi.classes(),
  ]);
  const first = valuesOf(inquiry);
  const today = todayInIndia();
  return {
    title: `Change ${first.childName}`,
    start: { ...first },
    fields: () => [
      { key: 'parentName', label: "Parent's name *", kind: 'text', max: 80 },
      { key: 'mobile', label: 'Mobile number *', kind: 'mobile' },
      { key: 'email', label: 'Email', kind: 'text', max: 120 },
      { key: 'childName', label: "Child's name *", kind: 'text', max: 80 },
      { key: 'childDob', label: 'Date of birth', kind: 'date' },
      {
        key: 'childGender',
        label: 'Boy or girl',
        kind: 'choice',
        options: CHILD_GENDERS,
        clearable: true,
      },
      {
        key: 'classId',
        label: 'Class asked',
        kind: 'choice',
        options: classes.map(c => ({ id: c.id, label: c.name })),
        clearable: true,
      },
      { key: 'session', label: 'Session', kind: 'text', max: 20 },
      {
        key: 'previousSchool',
        label: 'Present school',
        kind: 'text',
        max: 120,
      },
      { key: 'source', label: 'Heard from', kind: 'choice', options: SOURCES },
      { key: 'nextFollowUp', label: 'Ring again on', kind: 'date' },
      { key: 'notes', label: 'Note', kind: 'text', long: true, max: 500 },
    ],
    check: ({ text }) => {
      const found = check(text as unknown as InquiryValues, today);
      // A day that passed and was not touched is not a mistake of now.
      if (text.nextFollowUp === first.nextFollowUp) {
        delete found.nextFollowUp;
      }
      return found;
    },
    send: async ({ text }) => {
      const body = changesOf(first, toInput(text as unknown as InquiryValues));
      if (Object.keys(body).length > 0) {
        await authedApi.put(`/inquiries/${id}`, body);
      }
    },
    done: 'Saved',
  };
}

export function askPersonChange(
  kind: PersonKind,
  p: { id: string } & { [K in keyof PersonValues]: string | null },
): AskSpec {
  const first = emptyPerson();
  for (const key of Object.keys(first) as (keyof PersonValues)[]) {
    first[key] = p[key] ?? '';
  }
  return {
    title: `Change ${first.name}`,
    start: { ...first },
    fields: () => [
      { key: 'name', label: 'Name *', kind: 'text', max: 80 },
      { key: 'mobile', label: 'Mobile number *', kind: 'mobile' },
      {
        key: 'wants',
        label: PERSON_TEXT[kind].wants,
        kind: 'text',
        max: 80,
        example: PERSON_TEXT[kind].wantsExample,
      },
      { key: 'email', label: 'Email', kind: 'text', max: 120 },
      { key: 'notes', label: 'Note', kind: 'text', long: true, max: 500 },
    ],
    check: ({ text }) => checkPerson(text as unknown as PersonValues),
    send: async ({ text }) => {
      const body = changesOf(
        first,
        personInput(kind, text as unknown as PersonValues),
      );
      if (Object.keys(body).length > 0) {
        await authedApi.put(`/inquiries/people/${p.id}`, body);
      }
    },
    done: 'Saved',
  };
}

/** Tomorrow and in a week: the two days the desk picks most. */
export const usualDays = (today = todayInIndia()) => [
  addDays(today, 1),
  addDays(today, 7),
];
