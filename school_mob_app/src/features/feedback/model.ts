/** Who wrote a note: a teacher (`role` null), or the school ("School admin", "Principal", 2026-12-30). */
export interface FeedbackAuthor {
  name: string;
  role?: string | null;
}

/** "Katil (School admin)" for the school's note, the teacher's name for a teacher's. */
export const feedbackBy = (a: FeedbackAuthor) =>
  a.role ? `${a.name} (${a.role})` : a.name;

/** What Save says when the school wrote it: whom it reached (a class with no class teacher yet keeps it for the school, and the teachers chosen). */
export const sentTo = (classTeachers: string[], also: string[] = []) => {
  const to = [...classTeachers.map(n => `${n} (class teacher)`), ...also];
  return to.length === 0
    ? 'Feedback saved. This class has no class teacher yet, so only the school sees it.'
    : `Feedback saved. Sent to ${to.join(', ')}.`;
};

/** An answer under a note (2026-12-30): the class teacher's, the school's, a teacher's it was sent to. */
export interface FeedbackReply {
  id: string;
  text: string;
  createdAt: string;
  author: FeedbackAuthor;
  mine: boolean;
}

/** The teachers of a child's class, for the school's "Also send to". */
export interface FeedbackTeachers {
  classTeacher: { id: string; name: string } | null;
  teachers: { id: string; name: string; subjects: string[] }[];
}

/** The Inbox's filters: one class, and who wrote it ("school" or a teacher's id). */
export interface InboxFilter {
  classId?: string;
  by?: string;
}

/** Feedback about a child (2026-12-18): a teacher's note with its day and time; only the class teacher and the school read it, never the parent. */
export interface FeedbackNote {
  id: string;
  text: string;
  createdAt: string;
  author: FeedbackAuthor;
  /** When the school wrote it: the class teachers it went to. */
  classTeachers?: string[];
  /** The subject teachers the school's note also went to. */
  sharedWith?: string[];
  replies?: FeedbackReply[];
  /** Written by me. */
  mine: boolean;
}

/** `GET /classroom/feedback`: the notes about one child that I may read (`canSeeAll`: the child's class teacher reads every teacher's). */
export interface FeedbackList {
  canSeeAll: boolean;
  items: FeedbackNote[];
}

/** One note in the school's Feedback Inbox (`GET /classroom/feedback/all`). */
export interface FeedbackInboxItem {
  id: string;
  text: string;
  createdAt: string;
  author: FeedbackAuthor;
  student: { id: string; name: string };
  classLabel: string;
  sharedWith?: string[];
  replies?: FeedbackReply[];
}

export interface FeedbackInboxPage {
  items: FeedbackInboxItem[];
  more: boolean;
}

export const NEEDS_TEXT = 'Write the feedback';
