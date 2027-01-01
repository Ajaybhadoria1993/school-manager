/** What can be locked once given (docs/requests.md): the same words as the server's CHANGE_KINDS. */
export type ChangeKind = "student_document" | "person_document" | "person_resume" | "inquiry_resume" | "diary_photo" | "diary_entry" | "marks" | "test_marks" | "subject_target" | "exam_chapters";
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

export type RequestStatus = "pending" | "approved" | "declined" | "used";

/** The one thing a request is about: `part` is a document key ("aadhaarCard", "aadhaarCard:back"), "resume", "photo", "taught" / "homework", "targets" or a student's id. */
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
  /** A request for a child's marks: what they were and what is asked for ("40 / 50", "45 / 50"). Accepting it writes them. */
  newMarks?: { from: string; to: string };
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
