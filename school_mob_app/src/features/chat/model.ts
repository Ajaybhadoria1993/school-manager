/** One to one chat between the people of a school (docs/chat.md). */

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
  note: string | null;
}

export interface ChatMessage {
  id: string;
  fromId: string;
  toId: string;
  text: string;
  readAt: string | null;
  createdAt: string;
}

export interface ChatPage {
  /** Oldest first inside the page. */
  items: ChatMessage[];
  hasMore: boolean;
}

export const CHAT_TEXT_MAX = 2000;
export const THREAD_PAGE = 30;

export type ChatGroup = 'all' | 'teachers' | 'staff' | 'admin';

export const CHAT_GROUPS: { key: ChatGroup; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'teachers', label: 'Teachers' },
  { key: 'staff', label: 'Staff' },
  { key: 'admin', label: 'Admin' },
];

const ROLES: Record<ChatGroup, readonly string[] | null> = {
  all: null,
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
  p.lastText
    ? `${p.lastMine ? 'You: ' : ''}${p.lastText}`
    : p.note
    ? `${p.roleLabel} · ${p.note}`
    : p.roleLabel;
