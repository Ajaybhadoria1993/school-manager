/** One to one chat between the people of a school, and with the parents in their app (docs/chat.md). */

export interface ChatPerson {
  userId: string;
  name: string;
  role: string;
  roleLabel: string;
  lastText: string | null;
  lastAt: string | null;
  /** The last message of the conversation is mine. */
  lastMine: boolean;
  unread: number;
  /** False for someone with no open login yet: listed, never written to. */
  canChat: boolean;
  /** False for a conversation that can only be read now (the child changed class, the login was closed). */
  canWrite: boolean;
  /** Why they cannot be reached or written to. */
  note: string | null;
  /** I blocked them, and may take that back. */
  blocked: boolean;
  /** False for the admin and the principal, whom nobody can block. */
  canBlock: boolean;
}

/** A child in the Students list: the message goes to the parent who uses the app. */
export interface ChatStudent {
  id: string;
  name: string;
  classLabel: string | null;
  parentName: string | null;
  relation: string | null;
  /** The parent's login; null while they cannot be written to. */
  userId: string | null;
  canChat: boolean;
  note: string | null;
}

export interface ChatStudentsPage {
  /** False for someone who writes to no parent: there is no Students list for them. */
  allowed: boolean;
  items: ChatStudent[];
  page: number;
  total: number;
  totalPages: number;
}

export interface ChatMessage {
  id: string;
  fromId: string;
  toId: string;
  /** Only on a message that came on the live line. */
  fromName?: string;
  /** Its words, or what stands in their place once it is `gone`. */
  text: string;
  /** "hidden": I took it off my own screen. "removed": the school took it away. */
  gone?: 'hidden' | 'removed' | null;
  readAt: string | null;
  createdAt: string;
}

export interface ChatPage {
  /** Oldest first inside the page. */
  items: ChatMessage[];
  hasMore: boolean;
}

/** Why somebody reports a message or a person (the server's REPORT_REASONS). */
export const REPORT_REASONS = [
  { key: 'abuse', label: 'Rude or abusive' },
  { key: 'threat', label: 'Threat or bullying' },
  { key: 'sexual', label: 'Sexual or indecent' },
  { key: 'child', label: 'Puts a child at risk' },
  { key: 'spam', label: 'Spam or fraud' },
  { key: 'other', label: 'Something else' },
];
export const REPORT_NOTE_MAX = 500;

/** `messageId`: one message of theirs; without it the report is about the person. */
export interface ChatReportInput {
  reason: string;
  note: string;
  messageId?: string;
}

export interface ChatReportPerson {
  userId: string;
  name: string;
  /** Empty for someone who has left. */
  roleLabel: string;
}

/** A report about a message or a person, as the admin and the principal see it. */
export interface ChatReport {
  id: string;
  by: ChatReportPerson;
  who: ChatReportPerson;
  reason: string;
  note: string | null;
  /** null for a report about the person. */
  message: { text: string; at: string } | null;
  at: string;
  /** null while it waits. */
  doneAt: string | null;
  doneBy: string | null;
  /** The message is gone for both. */
  removed: boolean;
  /** The reported person's chat is stopped. */
  stopped: boolean;
  canStop: boolean;
}

export type ChatReportAction =
  | 'remove'
  | 'restore'
  | 'stop'
  | 'allow'
  | 'close';

export const CHAT_TEXT_MAX = 2000;
export const THREAD_PAGE = 30;

export type ChatGroup = 'all' | 'students' | 'teachers' | 'staff' | 'admin';

/** Students is only for the ones who may write to parents (the server says who). */
export const CHAT_GROUPS: { key: ChatGroup; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'students', label: 'Students' },
  { key: 'teachers', label: 'Teachers' },
  { key: 'staff', label: 'Staff' },
  { key: 'admin', label: 'Admin' },
];

const ROLES: Record<ChatGroup, readonly string[] | null> = {
  all: null,
  students: ['parent'],
  teachers: ['teacher'],
  staff: ['accountant', 'receptionist', 'management', 'staff'],
  admin: ['school_admin', 'principal'],
};

export const inGroup = (role: string, group: ChatGroup) => {
  const roles = ROLES[group];
  return !roles || roles.includes(role);
};

/** The line under a name: the last message, or who they are. */
export const personLine = (p: ChatPerson) =>
  p.blocked
    ? `${p.roleLabel} · You blocked them`
    : p.lastText
    ? `${p.lastMine ? 'You: ' : ''}${p.lastText}`
    : p.note
    ? `${p.roleLabel} · ${p.note}`
    : p.roleLabel;

/** The line under a child: their parent, and why that parent cannot be written to yet. */
export const studentLine = (s: ChatStudent) =>
  [
    s.parentName && `${s.parentName}${s.relation ? ` (${s.relation})` : ''}`,
    s.note,
  ]
    .filter(Boolean)
    .join(' · ');
