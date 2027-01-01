/** Chat between a parent and the school: their child's class teacher, the reception and the accounts (docs/chat.md). */

export interface ChatPerson {
  userId: string;
  name: string;
  role: string;
  /** Who they are to this parent ("Asha's class teacher", "Receptionist"). */
  roleLabel: string;
  lastText: string | null;
  lastAt: string | null;
  /** The last message of the conversation is mine. */
  lastMine: boolean;
  unread: number;
  /** False for a class teacher who is not on chat yet: listed, never written to. */
  canChat: boolean;
  /** False for a conversation that can only be read now (the child has another class teacher). */
  canWrite: boolean;
  /** Why they cannot be reached or written to. */
  note: string | null;
  /** I blocked them, and may take that back. */
  blocked: boolean;
  /** False for the admin and the principal, whom nobody can block. */
  canBlock: boolean;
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

export const CHAT_TEXT_MAX = 2000;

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
export const THREAD_PAGE = 30;

export type ChatGroup = 'all' | 'teachers' | 'staff';

/** The lists, with what each says while it is empty. */
export const CHAT_GROUPS: { key: ChatGroup; label: string; none: string }[] = [
  { key: 'all', label: 'All', none: 'Nobody to write to yet.' },
  {
    key: 'teachers',
    label: 'Teachers',
    none: 'Your child has no class teacher yet.',
  },
  {
    key: 'staff',
    label: 'Staff',
    none: 'Nobody from the school office is on chat yet.',
  },
];

/** Staff is everyone who is not a teacher: the reception, the accounts, and the principal once they have written. */
export const inGroup = (role: string, group: ChatGroup) =>
  group === 'all' || (role === 'teacher') === (group === 'teachers');

/** The lines under a name: who they are to this parent, then the last message or why they cannot be reached. */
export const personLines = (p: ChatPerson) =>
  [
    p.roleLabel,
    p.blocked
      ? 'You blocked them'
      : p.lastText
      ? `${p.lastMine ? 'You: ' : ''}${p.lastText}`
      : p.note,
  ]
    .filter(Boolean)
    .join('\n');
