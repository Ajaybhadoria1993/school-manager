/** Chat between the people of a school, and with the parents in their app (docs/chat.md). */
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
  /** Their teacher or staff record, when they cannot be written to. */
  recordId: string | null;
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
  limit: number;
  total: number;
  totalPages: number;
}

export interface ChatMessage {
  id: string;
  fromId: string;
  toId: string;
  /** Only on a message that came on the socket. */
  fromName?: string;
  /** Its words, or what stands in their place once it is `gone`. */
  text: string;
  /** "hidden": I took it off my own screen. "removed": the school took it away. */
  gone?: "hidden" | "removed" | null;
  readAt: string | null;
  createdAt: string;
}

export interface ChatPage {
  items: ChatMessage[];
  hasMore: boolean;
}

export interface ChatReportPerson {
  userId: string;
  name: string;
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

export type ChatReportAction = "remove" | "restore" | "stop" | "allow" | "close";

/** `by` opened the conversation they have with `with`. */
export interface ChatReadSignal {
  by: string;
  with: string;
}
