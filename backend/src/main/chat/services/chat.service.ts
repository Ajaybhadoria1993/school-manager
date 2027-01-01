import { Types } from "mongoose";
import { pushTo } from "../../../realtime/socket";
import { PushService } from "../../notifications/services/push.service";
import { loginRoleOf, staffRoleLabel } from "../../staff/constants";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { User } from "../../users/models/User";
import { CHAT_PUSH_TEXT_MAX, CHAT_ROLES, GONE } from "../constants";
import { ChatMessage, type IChatMessage } from "../models/ChatMessage";
import { chatSchoolOf, contactsOfParent, LOGIN_FIELDS, nameForOther, pairOf, staffLogins, standsOf, type ChatCaller, type ChatSchool, type ChatStand } from "./chatRule";

export interface ChatPersonDto {
  userId: string;
  name: string;
  role: string;
  roleLabel: string;
  lastText: string | null;
  lastAt: string | null;
  lastMine: boolean;
  unread: number;
  /** False for a person of the school who cannot be reached yet (no open login): listed, never written to. */
  canChat: boolean;
  /** False for a conversation that can only be read now (the child changed class, the login was closed). */
  canWrite: boolean;
  /** Why they cannot be reached or written to. */
  note: string | null;
  /** I blocked them, and may take that back. */
  blocked: boolean;
  /** False for the admin and the principal, whom nobody can block, and for someone who is not on chat yet. */
  canBlock: boolean;
  /** Their teacher or staff record, for the page where a login is given; null for someone listed by their login. */
  recordId: string | null;
}

export interface ChatMessageDto {
  id: string;
  fromId: string;
  toId: string;
  fromName?: string;
  /** Its words, or what stands in their place once it is `gone`. */
  text: string;
  /** "hidden": I took it off my own screen. "removed": the school took it away. */
  gone: keyof typeof GONE | null;
  readAt: string | null;
  createdAt: string;
}

const asId = (id: string) => new Types.ObjectId(id);

/** What became of a message for the one who reads it: only the one it was written to can have hidden it. */
const goneFor = (m: IChatMessage, me: string): ChatMessageDto["gone"] => (m.removedAt ? "removed" : m.hiddenAt && m.toId.toString() === me ? "hidden" : null);

const textFor = (m: IChatMessage, me: string): string => {
  const gone = goneFor(m, me);
  return gone ? GONE[gone] : m.text;
};

const toDto = (m: IChatMessage, me: string): ChatMessageDto => ({
  id: m._id.toString(),
  fromId: m.fromId.toString(),
  toId: m.toId.toString(),
  text: textFor(m, me),
  gone: goneFor(m, me),
  readAt: m.readAt ? m.readAt.toISOString() : null,
  createdAt: m.createdAt.toISOString(),
});

/** The text as a phone's notification shows it, never cut in the middle of an emoji. */
function shortened(text: string): string {
  const letters = [...text];
  return letters.length > CHAT_PUSH_TEXT_MAX ? `${letters.slice(0, CHAT_PUSH_TEXT_MAX - 1).join("").trimEnd()}…` : text;
}

interface Thread {
  last: IChatMessage;
  unread: number;
  /** How many of its messages the other one wrote. */
  theirs: number;
}

/** One person as the lists show them; with no thread, only who they are and whether I may write. */
export const personDto = (stand: ChatStand, me: string, thread?: Thread): ChatPersonDto => ({
  userId: stand.userId,
  name: stand.name,
  role: stand.role,
  roleLabel: stand.roleLabel,
  lastText: thread ? textFor(thread.last, me) : null,
  lastAt: thread?.last.createdAt.toISOString() ?? null,
  lastMine: thread?.last.fromId.toString() === me,
  unread: thread?.unread ?? 0,
  canChat: true,
  canWrite: !stand.closed,
  note: stand.closed,
  blocked: stand.blocked,
  canBlock: stand.canBlock,
  recordId: null,
});

/** Someone who cannot be reached yet: listed so nobody looks missing, with why. */
const unreachable = (person: Pick<ChatPersonDto, "userId" | "name" | "role" | "roleLabel" | "note" | "recordId">): ChatPersonDto => ({
  ...person,
  lastText: null,
  lastAt: null,
  lastMine: false,
  unread: 0,
  canChat: false,
  canWrite: false,
  blocked: false,
  canBlock: false,
});

/** The teachers and staff of the school who have no open login. `listed`: the logins that are in the list already. */
async function notReachable(records: Types.ObjectId[], listed: Set<string>): Promise<ChatPersonDto[]> {
  const found = await Promise.all(
    records.map(async (tenantId) => {
      const [teachers, staff] = await Promise.all([
        Teacher.find({ tenantId, isActive: true }).select("name userId").lean(),
        // A staff member who also teaches is among the teachers.
        StaffMember.find({ tenantId, status: { $ne: "inactive" }, teacherId: null }).select("name userId role roleOther accessMode").lean(),
      ]);
      return [
        ...teachers.map((t) => ({ recordId: t._id, userId: t.userId, name: t.name, key: "teacher", role: "teacher", roleLabel: "Teacher" })),
        ...staff.map((m) => ({ recordId: m._id, userId: m.userId, name: m.name, key: "staff", role: loginRoleOf(m.role, false, m.accessMode) === "principal" ? "principal" : "staff", roleLabel: staffRoleLabel(m.role, m.roleOther) })),
      ];
    })
  );
  return found
    .flat()
    .filter((p) => !p.userId || !listed.has(p.userId.toString()))
    .map((p) =>
      unreachable({
        userId: `${p.key}-${p.recordId.toString()}`,
        name: p.name,
        role: p.role,
        roleLabel: p.roleLabel,
        // A login that was made but not opened (or has been switched off) is not "none".
        note: p.userId ? "Login not active yet" : "No login yet",
        recordId: p.recordId.toString(),
      })
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** My conversations, by the other person: the last message, what I have not read, and how much of it is theirs. */
async function threadsOf(school: Types.ObjectId, me: string): Promise<Map<string, Thread>> {
  const mine = asId(me);
  const threads = await ChatMessage.aggregate<Thread>([
    { $match: { tenantId: school, $or: [{ fromId: mine }, { toId: mine }] } },
    { $sort: { _id: -1 } },
    {
      $group: {
        _id: "$pair",
        last: { $first: "$$ROOT" },
        unread: { $sum: { $cond: [{ $and: [{ $eq: ["$toId", mine] }, { $eq: ["$readAt", null] }] }, 1, 0] } },
        theirs: { $sum: { $cond: [{ $eq: ["$toId", mine] }, 1, 0] } },
      },
    },
  ]);
  return new Map(threads.map((t) => [(t.last.fromId.toString() === me ? t.last.toId : t.last.fromId).toString(), t]));
}

/** Whom a parent may write to, with the class teachers who have no open login yet after them. */
async function aroundParent(me: ChatCaller, school: ChatSchool): Promise<{ logins: string[]; waiting: ChatPersonDto[] }> {
  const contacts = await contactsOfParent(me, school);
  return {
    logins: contacts.filter((c) => c.reachable).map((c) => c.userId),
    waiting: contacts.filter((c) => !c.reachable).map(({ userId, name, role, roleLabel }) => unreachable({ userId, name, role, roleLabel, note: "Not on chat yet", recordId: null })),
  };
}

/** Everyone who works at the school, with the ones who have no open login yet after them (one whose login was closed stays with the conversation we had). */
async function aroundStaff(school: ChatSchool, spokenWith: string[]): Promise<{ logins: string[]; waiting: ChatPersonDto[] }> {
  const logins = (await User.find(staffLogins(school)).select("_id").lean()).map((u) => u._id.toString());
  return { logins, waiting: await notReachable(school.records, new Set([...logins, ...spokenWith])) };
}

/** Who may write to whom is chatRule.ts; the routes ask it before any of these that name another person. */
export class ChatService {
  /**
   * The conversations first, newest first (a parent's too, and one that can only be read now), then those one can write to by name (for a
   * parent the class teacher, the reception, the accounts), then those not reachable yet.
   */
  static async people(me: ChatCaller): Promise<ChatPersonDto[]> {
    const school = await chatSchoolOf(me.tenantId);
    const threads = await threadsOf(school.root, me.userId);
    const around = me.role === "parent" ? await aroundParent(me, school) : await aroundStaff(school, [...threads.keys()]);
    const wanted = new Set([...around.logins, ...threads.keys()]);
    wanted.delete(me.userId);
    const others = await User.find({ _id: { $in: [...wanted].map(asId) }, tenantId: { $in: school.records }, role: { $in: CHAT_ROLES } }).select(LOGIN_FIELDS).lean();
    const inOrder = me.role === "parent" ? around.logins : [];
    const wroteToMe = new Set([...threads].flatMap(([id, t]) => (t.theirs > 0 ? [id] : [])));
    const rows = (await standsOf(me, school, others, wroteToMe))
      .map((stand) => personDto(stand, me.userId, threads.get(stand.userId)))
      .sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? "") || inOrder.indexOf(a.userId) - inOrder.indexOf(b.userId) || a.name.localeCompare(b.name));
    return [...rows, ...around.waiting];
  }

  /** A parent's app asks this as it opens, which is how the school knows that they can be written to (`User.chatAt`). */
  static async unread(me: ChatCaller): Promise<{ unread: number }> {
    const { root } = await chatSchoolOf(me.tenantId);
    if (me.role === "parent") await User.updateOne({ _id: asId(me.userId), chatAt: null }, { $set: { chatAt: new Date() } });
    return { unread: await ChatMessage.countDocuments({ tenantId: root, toId: asId(me.userId), readAt: null }) };
  }

  /** One page of a conversation, oldest first within it; `before` = the first id of the page below. */
  static async messages(me: ChatCaller, otherId: string, query: { before?: string; limit: number }): Promise<{ items: ChatMessageDto[]; hasMore: boolean }> {
    const { root } = await chatSchoolOf(me.tenantId);
    const rows = await ChatMessage.find({ tenantId: root, pair: pairOf(me.userId, otherId), ...(query.before ? { _id: { $lt: asId(query.before) } } : {}) })
      .sort({ _id: -1 })
      .limit(query.limit + 1)
      .lean();
    return { items: rows.slice(0, query.limit).reverse().map((m) => toDto(m, me.userId)), hasMore: rows.length > query.limit };
  }

  /** The message goes to every screen the two have open, and rings the other's phone. */
  static async send(me: ChatCaller, otherId: string, text: string): Promise<ChatMessageDto> {
    const { root } = await chatSchoolOf(me.tenantId);
    const [made, fromName] = await Promise.all([ChatMessage.create({ tenantId: root, pair: pairOf(me.userId, otherId), fromId: asId(me.userId), toId: asId(otherId), text }), nameForOther(me)]);
    const dto = toDto(made.toObject(), me.userId);
    const live = { ...dto, fromName };
    pushTo(otherId, "chat:message", live);
    pushTo(me.userId, "chat:message", live);
    // Not waited for: the message is saved, and a phone that cannot be reached must not hold the sender up (`deliver` never throws).
    void PushService.deliver([
      {
        _id: made._id,
        tenantId: root,
        userId: made.toId,
        kind: "chat.message",
        title: fromName,
        body: shortened(text),
        link: null,
        childId: null,
        // The app opens the conversation with the sender, and a new message takes the place of their last one in the phone's tray.
        extra: { fromId: me.userId, fromName },
        tag: `chat-${me.userId}`,
      },
    ]);
    return dto;
  }

  /** The conversation was opened: what the other wrote is read. Both are told, so the writer sees "Seen". Answers with all still unread. */
  static async read(me: ChatCaller, otherId: string): Promise<{ unread: number }> {
    const { root } = await chatSchoolOf(me.tenantId);
    const done = await ChatMessage.updateMany({ tenantId: root, toId: asId(me.userId), fromId: asId(otherId), readAt: null }, { $set: { readAt: new Date() } });
    const answer = await ChatService.unread(me);
    if (done.modifiedCount > 0) {
      pushTo(me.userId, "chat:read", { by: me.userId, with: otherId });
      pushTo(otherId, "chat:read", { by: me.userId, with: otherId });
    }
    return answer;
  }
}
