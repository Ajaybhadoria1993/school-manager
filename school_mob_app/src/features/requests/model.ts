/**
 * Change requests (docs/requests.md; mirrors FrontEnd-React/src/utils/changeRequests.ts). What is given once (a document, a CW/HW
 * photo, the words of a day, a child's marks, an exam's syllabus) is its giver's to change for 15 minutes, then only after the school admin accepts a request;
 * one accepted request is one change.
 */
import type { AuthUser } from '@/core/session/types';

export type ChangeKind =
  | 'student_document'
  | 'person_document'
  | 'person_resume'
  | 'inquiry_resume'
  | 'diary_photo'
  | 'diary_entry'
  | 'marks'
  | 'test_marks'
  | 'subject_target'
  | 'exam_chapters';

export type RequestStatus = 'pending' | 'approved' | 'declined' | 'used';

/** The thing a request is about: a document side ("panCard", "panCard:back"), "photo", "taught" / "homework", or a child's id for marks. */
export interface ChangeTarget {
  kind: ChangeKind;
  targetId: string;
  part: string;
}

export interface ChangeRequest extends ChangeTarget {
  id: string;
  title: string;
  detail: string;
  reason: string;
  /** A request for a child's marks: what they were and what is asked for ("40 / 50", "45 / 50"). Accepting it writes them. */
  newMarks?: { from: string; to: string };
  status: RequestStatus;
  requestedBy: { userId: string; name: string; role: string };
  decidedBy: { userId: string; name: string } | null;
  decidedAt: string | null;
  note: string | null;
  createdAt: string;
}

/**
 * Where a thing stands for the signed-in person: `free` (nothing given, or they answer requests), `locked` (given; a request is needed),
 * `asked` (a request waits), `allowed` (accepted: one change), `declined` (the last request was declined).
 */
export type LockState = 'free' | 'locked' | 'asked' | 'allowed' | 'declined';

/** A resume and the targets are not locked since 2026-12-29: their words are for the requests sent before. */
export const KIND_WORD: Record<ChangeKind, string> = {
  student_document: 'Student document',
  person_document: 'Document',
  person_resume: 'Resume',
  inquiry_resume: 'Inquiry resume',
  diary_photo: 'CW/HW photo',
  diary_entry: 'CW/HW',
  marks: 'Marks',
  test_marks: 'Class test marks',
  subject_target: 'Targets',
  exam_chapters: 'Exam syllabus',
};

export const ROLE_WORD: Record<string, string> = {
  school_admin: 'School admin',
  principal: 'Principal',
  accountant: 'Accountant',
  teacher: 'Teacher',
  receptionist: 'Receptionist',
  management: 'Management',
  staff: 'Staff',
};

/** The session says who answers requests; a session from an older server has no word, and then the school admin does. */
export const decidesRequests = (user: AuthUser | null | undefined): boolean =>
  !!user && (user.decidesRequests ?? user.role === 'school_admin');

export const targetKey = (t: ChangeTarget) =>
  `${t.kind}|${t.targetId}|${t.part}`;

/** The part of a document side: "aadhaarCard", or "aadhaarCard:back". */
export const documentPart = (key: string, side: 'front' | 'back') =>
  side === 'back' ? `${key}:back` : key;

/** Each thing's newest request of the person (the server sends them newest first). */
export function latestByTarget(
  items: readonly ChangeRequest[],
): Map<string, ChangeRequest> {
  const latest = new Map<string, ChangeRequest>();
  for (const r of items) {
    if (!latest.has(targetKey(r))) {
      latest.set(targetKey(r), r);
    }
  }
  return latest;
}

export function lockStateOf(
  decides: boolean,
  given: boolean,
  latest: ChangeRequest | undefined,
): LockState {
  if (decides || !given) {
    return 'free';
  }
  if (!latest || latest.status === 'used') {
    return 'locked';
  }
  if (latest.status === 'pending') {
    return 'asked';
  }
  return latest.status === 'approved' ? 'allowed' : 'declined';
}

export const mayChangeNow = (state: LockState) =>
  state === 'free' || state === 'allowed';

/** How long a person changes what they gave on their own (2026-12-30; since 2026-12-29 everything given): the server's CHANGE_GRACE_MINUTES. */
export const GRACE_MINUTES = 15;

/** What was given, with until when the person looking may still change it on their own (ISO; the server says it). */
export interface Given {
  changeableUntil?: string;
}

/** Still inside the minutes the person who gave it may change it on their own. */
export const isFresh = (given: Given | null | undefined, now = Date.now()) =>
  !!given?.changeableUntil && Date.parse(given.changeableUntil) > now;

/** Given, and its minutes are over (or someone else gave it): the server said so, or the time has passed since the screen was read. */
export const isLocked = (thing: Given & { locked?: boolean }) =>
  !!thing.locked || (!!thing.changeableUntil && !isFresh(thing));

/** The soonest end of the minutes still running among these, or null. */
export const freshTill = (
  things: readonly (Given | null | undefined)[],
): string | null =>
  things.flatMap(t => (isFresh(t) ? [t!.changeableUntil!] : [])).sort()[0] ??
  null;

/** The words of "Are you sure?" before giving something: its giver may change it for a few minutes, then only with the admin's permission. */
export const sureWords = (what: string, saving = false) =>
  saving
    ? `Check that ${what} are right before you save. You can change them for ${GRACE_MINUTES} minutes after they are first saved. After that they cannot be changed without the school admin's permission.`
    : `Check that ${what} is right before you upload it. You can change or remove it for ${GRACE_MINUTES} minutes after uploading. After that it cannot be changed or deleted without the school admin's permission.`;

/** One line of the record of a child's marks: what it was (null: the first entry), what it became (null: taken away), when and by whom. */
export interface MarkLogLine {
  from: string | null;
  to: string | null;
  at: string;
  by: string;
  role: string;
  /** Changed by a request this person accepted. */
  acceptedBy?: string;
}

/** How many times a child's marks were changed after they were first entered. */
export const timesChanged = (history: readonly MarkLogLine[] | undefined) =>
  (history ?? []).filter(h => h.from !== null).length;

/** "Entered 15 / 20", "15 / 20 → 16 / 20", "16 / 20 taken away". */
export const historyWords = (h: Pick<MarkLogLine, 'from' | 'to'>) =>
  h.from === null
    ? `Entered ${h.to ?? ''}`
    : h.to === null
    ? `${h.from} taken away`
    : `${h.from} → ${h.to}`;

/** "Changed once", "Changed 3 times". */
export const changedText = (times: number) =>
  times === 1 ? 'Changed once' : `Changed ${times} times`;
