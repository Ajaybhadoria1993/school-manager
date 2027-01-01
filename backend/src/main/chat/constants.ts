import type { UserRole } from "../users/models/User";

/** The people of a school who sign in on the website or the staff app: they all chat with each other. */
export const CHAT_STAFF_ROLES = ["school_admin", "principal", "accountant", "teacher", "receptionist", "management", "staff"] as const satisfies readonly UserRole[];
/** Who may chat: those, and the parents in their app. Students are not here; the platform's admins have no school. */
export const CHAT_ROLES = [...CHAT_STAFF_ROLES, "parent"] as const satisfies readonly UserRole[];

/** Who looks at what is reported: the people who run the school. */
export const REPORT_READERS = ["school_admin", "principal"] as const satisfies readonly UserRole[];

/** Whom every parent may write to, besides their child's class teacher (the owner, 2027-01-01). */
export const DESK_ROLES = ["receptionist", "accountant"] as const satisfies readonly UserRole[];
export type DeskRole = (typeof DESK_ROLES)[number];

export const CHAT_TEXT_MAX = 2000;
/** What a phone's notification shows of a message: FCM carries 4 KB in all, and 2000 Hindi letters are more than that. */
export const CHAT_PUSH_TEXT_MAX = 180;

/** Why somebody reports a message or a person, in the words the three apps show. */
export const REPORT_REASONS = {
  abuse: "Rude or abusive",
  threat: "Threat or bullying",
  sexual: "Sexual or indecent",
  child: "Puts a child at risk",
  spam: "Spam or fraud",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
export const REPORT_NOTE_MAX = 500;

/** What the admin or the principal does about a report: take the message away (or put it back), stop the person's chat (or allow it), or nothing. */
export const REPORT_ACTIONS = ["remove", "restore", "stop", "allow", "close"] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];

/** What stands in place of a message that is not shown. */
export const GONE = {
  hidden: "You hid this message",
  removed: "This message was removed by the school",
} as const;

/** Why a conversation can only be read now. */
export const READ_ONLY = {
  childLeft: "Their child is not at the school now, so you can only read this chat.",
  otherClass: "Their child is not in your class now, so you can only read this chat.",
  notTheirs: "You can only read this chat now.",
  otherTeacher: "This is not your child's class teacher now, so you can only read this chat.",
  loginClosed: "Their login is closed, so you can only read this chat.",
  notOnChat: "They are not on chat yet.",
  blocked: "You blocked them. Unblock them to write again.",
  notTaking: "They are not taking messages now.",
  stopped: "The school has stopped your chat. Please talk to the school office.",
} as const;
