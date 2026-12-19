/** Feedback about a child (2026-12-18): a teacher's note with its day and time; only the class teacher and the school read it, never the parent. */
export interface FeedbackNote {
  id: string;
  text: string;
  createdAt: string;
  author: { name: string };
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
  author: { name: string };
  student: { id: string; name: string };
  classLabel: string;
}

export interface FeedbackInboxPage {
  items: FeedbackInboxItem[];
  more: boolean;
}

export const NEEDS_TEXT = 'Write the feedback';
