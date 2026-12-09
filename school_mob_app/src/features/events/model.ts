/**
 * Events and functions on the phone (2026-12-07, owner: "Event & Function ka tab banao... ise school fees se alag rakhna"; docs/events.md):
 * a program of the school and the money it asks a child, apart from the fees. The same words and rules as the website's Events page.
 */
import type { Tone } from '@/core/theme/theme';
import { dayRange, rupees } from '@/features/pages/format';
import type { Choice } from '@/shared/ui/forms';

export type Participation = 'compulsory' | 'optional';
export type EventStatus = 'upcoming' | 'on' | 'over';
export type EventRowStatus =
  | 'paid'
  | 'part'
  | 'due'
  | 'not_joining'
  | 'not_asked'
  | 'joining'
  | 'free';

export interface EventFigures {
  students: number;
  joining: number;
  notJoining: number;
  notAsked: number;
  paid: number;
  part: number;
  due: number;
  expected: number;
  collected: number;
  left: number;
}

export interface SchoolEvent {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  everyone: boolean;
  classIds: string[];
  classNames: string[];
  note: string | null;
  charge: { amount: number; dueDate: string | null } | null;
  participation: Participation;
  status: EventStatus;
  createdBy: string;
  figures: EventFigures;
}

export interface EventList {
  year: { id: string; name: string; status: string } | null;
  items: SchoolEvent[];
}

export interface EventBody {
  title: string;
  startDate: string;
  endDate: string | null;
  classIds: string[];
  note: string | null;
  charge: { amount: number; dueDate: string | null } | null;
  participation: Participation;
}

export interface EventStudent {
  studentId: string;
  name: string;
  admissionNumber: string;
  classId: string;
  classLabel: string;
  left: boolean;
  guardian: { name: string; mobile: string | null } | null;
  choice: 'yes' | 'no' | null;
  paid: number;
  due: number;
  status: EventRowStatus;
}

export interface EventReceipt {
  id: string;
  number: string;
  eventId: string;
  eventTitle: string;
  studentId: string;
  studentName: string;
  paidOn: string;
  amount: number;
  mode: string;
  reference: string | null;
  note: string | null;
  receivedBy: string;
  status: 'valid' | 'cancelled';
  cancelled: { at: string; by: string; reason: string } | null;
}

export const EVENT_STATUS_LOOK: Record<
  EventStatus,
  { label: string; tone: Tone }
> = {
  upcoming: { label: 'Upcoming', tone: 'blue' },
  on: { label: 'Today', tone: 'green' },
  over: { label: 'Over', tone: 'grey' },
};

export const ROW_LOOK: Record<EventRowStatus, { label: string; tone: Tone }> = {
  paid: { label: 'Paid', tone: 'green' },
  part: { label: 'Part paid', tone: 'amber' },
  due: { label: 'Due', tone: 'red' },
  not_joining: { label: 'Not joining', tone: 'grey' },
  not_asked: { label: 'Not asked', tone: 'sky' },
  joining: { label: 'Joining', tone: 'green' },
  free: { label: 'Taking part', tone: 'grey' },
};

/** The server's ways to pay an event (schoolEvents/constants.ts EVENT_PAY_MODES). */
export const EVENT_MODES: Choice[] = [
  { id: 'cash', label: 'Cash' },
  { id: 'upi', label: 'UPI' },
  { id: 'cheque', label: 'Cheque' },
  { id: 'bank_transfer', label: 'Bank transfer' },
  { id: 'card', label: 'Card' },
  { id: 'online', label: 'Online' },
];
/** A cheque and a bank transfer need their number (the server's MODES_NEEDING_REFERENCE). */
export const NEEDS_NUMBER = ['cheque', 'bank_transfer'];
export const modeName = (mode: string) =>
  EVENT_MODES.find(m => m.id === mode)?.label ?? mode;

export type EventShow =
  | 'all'
  | 'due'
  | 'paid'
  | 'joining'
  | 'not_joining'
  | 'not_asked';

/** "Whole school" or "Class 1, Class 2". */
export const forWhom = (e: Pick<SchoolEvent, 'everyone' | 'classNames'>) =>
  e.everyone ? 'Whole school' : e.classNames.join(', ');

/** "₹500 a child · Every child" / "₹500 a child · Those who say yes" / "No money". */
export const moneyWords = (e: Pick<SchoolEvent, 'charge' | 'participation'>) =>
  e.charge
    ? `${rupees(e.charge.amount)} a child · ${
        e.participation === 'optional' ? 'Those who say yes' : 'Every child'
      }`
    : e.participation === 'optional'
    ? 'No money · Those who say yes'
    : 'No money';

export const eventDays = (e: Pick<SchoolEvent, 'startDate' | 'endDate'>) =>
  dayRange(e.startDate, e.endDate);

/** How much of the expected money came in, 0 to 100. */
export const sharePaid = (f: EventFigures) =>
  f.expected > 0
    ? Math.min(100, Math.round((f.collected / f.expected) * 100))
    : 0;

/** The filter chips an event's children list has: money first for an event with a charge, yes/no for one children choose. */
export function showChoices(
  e: Pick<SchoolEvent, 'charge' | 'participation'>,
): { id: EventShow; label: string }[] {
  return [
    { id: 'all', label: 'All' },
    ...(e.charge
      ? [
          { id: 'due' as const, label: 'To pay' },
          { id: 'paid' as const, label: 'Paid' },
        ]
      : []),
    ...(e.participation === 'optional'
      ? [
          { id: 'joining' as const, label: 'Joining' },
          { id: 'not_joining' as const, label: 'Not joining' },
          { id: 'not_asked' as const, label: 'Not asked' },
        ]
      : []),
  ];
}

/** The children the chip, the class and the search leave (the same as the server's `show`). */
export function pickChildren(
  rows: EventStudent[],
  show: EventShow,
  classId: string | null,
  search: string,
): EventStudent[] {
  const words = search.trim().toLowerCase();
  return rows.filter(r => {
    if (classId && r.classId !== classId) return false;
    if (
      words &&
      !r.name.toLowerCase().includes(words) &&
      !r.admissionNumber.toLowerCase().includes(words)
    )
      return false;
    switch (show) {
      case 'due':
        return r.status === 'due' || r.status === 'part';
      case 'paid':
        return r.status === 'paid';
      case 'joining':
        return r.choice === 'yes';
      case 'not_joining':
        return r.status === 'not_joining';
      case 'not_asked':
        return r.status === 'not_asked';
      default:
        return true;
    }
  });
}

/** What a child still owes: a child not asked yet owes the whole amount if they pay (the server's rule). */
export const owes = (row: EventStudent, event: Pick<SchoolEvent, 'charge'>) =>
  row.status === 'not_asked' ? event.charge?.amount ?? 0 : row.due;

/** Whether the office can take money from this child now. */
export const canTakeFrom = (
  row: EventStudent,
  event: Pick<SchoolEvent, 'charge'>,
) => !!event.charge && row.status !== 'not_joining' && owes(row, event) > 0;

export type Problems = Record<string, string | undefined>;

export interface EventForm {
  title: string;
  startDate: string;
  endDate: string;
  scope: 'all' | 'some';
  classIds: string[];
  amount: string;
  dueDate: string;
  participation: Participation;
  note: string;
}

export const formOf = (e?: SchoolEvent | null): EventForm => ({
  title: e?.title ?? '',
  startDate: e?.startDate ?? '',
  endDate: e && e.endDate !== e.startDate ? e.endDate : '',
  scope: e && !e.everyone ? 'some' : 'all',
  classIds: e?.classIds ?? [],
  amount: e?.charge ? String(e.charge.amount) : '',
  dueDate: e?.charge?.dueDate ?? '',
  participation: e?.participation ?? 'compulsory',
  note: e?.note ?? '',
});

/** The website's checks with the same words; the server checks again. */
export function checkEvent(f: EventForm): Problems {
  const p: Problems = {};
  if (!f.title.trim()) p.title = 'Write the name of the event';
  if (!f.startDate) p.startDate = 'Choose the day';
  if (f.endDate && f.startDate && f.endDate < f.startDate)
    p.endDate = 'The last day cannot be before the first';
  if (f.scope === 'some' && f.classIds.length === 0)
    p.classIds = 'Choose the classes';
  const amount = Number(f.amount);
  if (f.amount.trim() && (!Number.isInteger(amount) || amount < 1))
    p['charge.amount'] = 'Enter the amount in rupees';
  const last = f.endDate || f.startDate;
  if (f.amount.trim() && f.dueDate && last && f.dueDate > last)
    p['charge.dueDate'] = 'The pay-by day cannot be after the event';
  return p;
}

export const bodyOf = (f: EventForm): EventBody => ({
  title: f.title.trim(),
  startDate: f.startDate,
  endDate: f.endDate || null,
  classIds: f.scope === 'some' ? f.classIds : [],
  note: f.note.trim() || null,
  charge: f.amount.trim()
    ? { amount: Number(f.amount), dueDate: f.dueDate || null }
    : null,
  participation: f.participation,
});

/** Take money: the amount, the number of a cheque or a transfer, and the day (never after today). */
export function checkPay(
  p: { amount: string; mode: string; reference: string; paidOn: string },
  owed: number,
  today: string,
): Problems {
  const found: Problems = {};
  const amount = Number(p.amount);
  if (!Number.isInteger(amount) || amount < 1)
    found.amount = 'Enter the amount in rupees';
  else if (amount > owed) found.amount = `Only ${rupees(owed)} is still to pay`;
  if (NEEDS_NUMBER.includes(p.mode) && !p.reference.trim())
    found.reference = 'Write the cheque or transaction number';
  if (!p.paidOn) found.paidOn = 'Choose the day';
  else if (p.paidOn > today) found.paidOn = 'The day cannot be in the future';
  return found;
}

/** The WhatsApp words that go with the receipt's link. */
export const eventReceiptWords = (
  name: string,
  title: string,
  amount: number,
) => `Receipt for ${name}: ${title}, ${rupees(amount)}`;
