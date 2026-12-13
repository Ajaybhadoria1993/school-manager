/** Chat between the people of a school (docs/chat.md). */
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
  /** Their teacher or staff record, when they cannot be written to. */
  recordId: string | null;
}

export interface ChatMessage {
  id: string;
  fromId: string;
  toId: string;
  /** Only on a message that came on the socket. */
  fromName?: string;
  text: string;
  readAt: string | null;
  createdAt: string;
}

export interface ChatPage {
  items: ChatMessage[];
  hasMore: boolean;
}

/** `by` opened the conversation they have with `with`. */
export interface ChatReadSignal {
  by: string;
  with: string;
}
