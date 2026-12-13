/** What can be locked once given (docs/requests.md): the same words as the server's CHANGE_KINDS. */
export type ChangeKind = "student_document" | "person_document" | "person_resume" | "inquiry_resume" | "diary_photo" | "marks" | "subject_target" | "exam_chapters";
export type RequestStatus = "pending" | "approved" | "declined" | "used";

/** The one thing a request is about: `part` is a document key ("aadhaarCard", "aadhaarCard:back"), "resume", "photo" or a student's id. */
export interface ChangeTarget {
  kind: ChangeKind;
  targetId: string;
  part: string;
}

export interface ChangeRequest extends ChangeTarget {
  id: string;
  title: string;
  detail: string | null;
  reason: string;
  status: RequestStatus;
  requestedBy: { id: string; name: string; role: string };
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
  note: string | null;
  usedAt: string | null;
  createdAt: string;
}

export interface ChangeRequestList {
  items: ChangeRequest[];
  pending: number;
}

/**
 * Where one thing given stands for the person looking at it: `free` (nothing locks it for them: the admin, or nothing given yet), `locked`
 * (a request is needed), `asked` (their request waits), `allowed` (accepted: one change), `declined` (their last request was declined).
 */
export type LockState = "free" | "locked" | "asked" | "allowed" | "declined";
