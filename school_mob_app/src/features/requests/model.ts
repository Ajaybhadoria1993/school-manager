/**
 * Change requests (docs/requests.md; mirrors FrontEnd-React/src/utils/changeRequests.ts). What is given once (a document, a resume, a CW/HW
 * photo, a child's marks) is changed again only after the school admin accepts a request; one accepted request is one change.
 */
import type { AuthUser } from '@/core/session/types';

export type ChangeKind =
  | 'student_document'
  | 'person_document'
  | 'person_resume'
  | 'inquiry_resume'
  | 'diary_photo'
  | 'marks'
  | 'subject_target'
  | 'exam_chapters';

export type RequestStatus = 'pending' | 'approved' | 'declined' | 'used';

/** The thing a request is about: a document side ("panCard", "panCard:back"), "resume", "photo", or a child's id for marks. */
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

export const KIND_WORD: Record<ChangeKind, string> = {
  student_document: 'Student document',
  person_document: 'Document',
  person_resume: 'Resume',
  inquiry_resume: 'Inquiry resume',
  diary_photo: 'CW/HW photo',
  marks: 'Marks',
  subject_target: 'Targets',
  exam_chapters: 'Exam chapters',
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

/** The words of "Are you sure?" before giving something that is then locked. */
export const sureWords = (what: string, saving = false) =>
  `Check that ${what} ${saving ? 'are' : 'is'} right. Once ${
    saving ? 'saved' : 'uploaded'
  }, ${
    saving ? 'they' : 'it'
  } cannot be changed or deleted without the school admin's permission.`;
