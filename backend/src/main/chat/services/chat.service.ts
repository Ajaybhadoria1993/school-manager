import { Types } from "mongoose";
import { pushTo } from "../../../realtime/socket";
import { ApiError } from "../../../utils/ApiError";
import { loginRoleOf, staffRoleLabel } from "../../staff/constants";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { User } from "../../users/models/User";
import { CHAT_ROLES } from "../constants";
import { ChatMessage, type IChatMessage } from "../models/ChatMessage";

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
  /** Why they cannot be reached. */
  note: string | null;
  /** Their teacher or staff record, for the page where a login is given; null for someone listed by their login. */
  recordId: string | null;
}

export interface ChatMessageDto {
  id: string;
  fromId: string;
  toId: string;
  fromName?: string;
  text: string;
  readAt: string | null;
  createdAt: string;
}

const roleWord = (role: string) => role.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const pairOf = (a: string, b: string) => [a, b].sort().join(":");
const asId = (id: string) => new Types.ObjectId(id);
const HEX_ID = /^[a-f\d]{24}$/;

const toDto = (m: Pick<IChatMessage, "_id" | "fromId" | "toId" | "text" | "readAt" | "createdAt">): ChatMessageDto => ({
  id: m._id.toString(),
  fromId: m.fromId.toString(),
  toId: m.toId.toString(),
  text: m.text,
  readAt: m.readAt ? m.readAt.toISOString() : null,
  createdAt: m.createdAt.toISOString(),
});

/** The open logins of every medium and branch of the school; the school's own record, which the messages are kept under. */
async function schoolOf(tenantId: string) {
  const records = await recordsOfSchool(tenantId);
  return { records, school: records[0], logins: { tenantId: { $in: records }, isActive: true, invitePending: { $ne: true }, role: { $in: CHAT_ROLES } } };
}

/** The teachers and staff of the school who have no open login: shown so nobody looks missing, with why. `reachable`: the logins that are. */
async function notReachable(records: Types.ObjectId[], reachable: Set<string>): Promise<ChatPersonDto[]> {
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
    .filter((p) => !p.userId || !reachable.has(p.userId.toString()))
    .map((p) => ({
      userId: `${p.key}-${p.recordId.toString()}`,
      name: p.name,
      role: p.role,
      roleLabel: p.roleLabel,
      lastText: null,
      lastAt: null,
      lastMine: false,
      unread: 0,
      canChat: false,
      // A login that was made but not opened (or has been switched off) is not "none".
      note: p.userId ? "Login not active yet" : "No login yet",
      recordId: p.recordId.toString(),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export class ChatService {
  /** The person written to: someone else of this school with an open login, or "not found" (also for another school's). */
  static async personOf(tenantId: string, me: string, otherId: string): Promise<void> {
    const { logins } = await schoolOf(tenantId);
    // `isValid` also takes any 12 characters, and the raw text is what `pair` is made of: only the id's own spelling is a person.
    const found = HEX_ID.test(otherId) && otherId !== me && (await User.exists({ ...logins, _id: asId(otherId) }));
    if (!found) throw ApiError.notFound("Person not found", "CHAT_PERSON_NOT_FOUND");
  }

  /** Everyone of the school: the conversations first, newest first, then those one can write to by name, then those not reachable yet. */
  static async people(tenantId: string, me: string): Promise<ChatPersonDto[]> {
    const { records, school, logins } = await schoolOf(tenantId);
    const mine = asId(me);
    const [users, threads] = await Promise.all([
      User.find({ ...logins, _id: { $ne: mine } }).select("name role roleLabel").lean(),
      ChatMessage.aggregate<{ last: IChatMessage; unread: number }>([
        { $match: { tenantId: school, $or: [{ fromId: mine }, { toId: mine }] } },
        { $sort: { _id: -1 } },
        { $group: { _id: "$pair", last: { $first: "$$ROOT" }, unread: { $sum: { $cond: [{ $and: [{ $eq: ["$toId", mine] }, { $eq: ["$readAt", null] }] }, 1, 0] } } } },
      ]),
    ]);
    const byOther = new Map(threads.map((t) => [(t.last.fromId.toString() === me ? t.last.toId : t.last.fromId).toString(), t]));
    const reachable = await User.find(logins).select("_id").lean();
    const open: ChatPersonDto[] = users
      .map((u) => {
        const t = byOther.get(u._id.toString());
        return {
          userId: u._id.toString(),
          name: u.name,
          role: u.role,
          roleLabel: u.roleLabel ?? roleWord(u.role),
          lastText: t?.last.text ?? null,
          lastAt: t?.last.createdAt.toISOString() ?? null,
          lastMine: t?.last.fromId.toString() === me,
          unread: t?.unread ?? 0,
          canChat: true,
          note: null,
          recordId: null,
        };
      })
      .sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? "") || a.name.localeCompare(b.name));
    return [...open, ...(await notReachable(records, new Set(reachable.map((u) => u._id.toString()))))];
  }

  static async unread(tenantId: string, me: string): Promise<{ unread: number }> {
    const { school } = await schoolOf(tenantId);
    return { unread: await ChatMessage.countDocuments({ tenantId: school, toId: asId(me), readAt: null }) };
  }

  /** One page of a conversation, oldest first within it; `before` = the first id of the page below. */
  static async messages(tenantId: string, me: string, otherId: string, query: { before?: string; limit: number }): Promise<{ items: ChatMessageDto[]; hasMore: boolean }> {
    const { school } = await schoolOf(tenantId);
    const rows = await ChatMessage.find({ tenantId: school, pair: pairOf(me, otherId), ...(query.before ? { _id: { $lt: asId(query.before) } } : {}) })
      .sort({ _id: -1 })
      .limit(query.limit + 1)
      .lean();
    return { items: rows.slice(0, query.limit).reverse().map(toDto), hasMore: rows.length > query.limit };
  }

  static async send(tenantId: string, me: string, otherId: string, text: string): Promise<ChatMessageDto> {
    const { school } = await schoolOf(tenantId);
    const [made, sender] = await Promise.all([ChatMessage.create({ tenantId: school, pair: pairOf(me, otherId), fromId: asId(me), toId: asId(otherId), text }), User.findById(me).select("name").lean()]);
    const dto = toDto(made.toObject());
    const live = { ...dto, fromName: sender?.name ?? "Someone" };
    pushTo(otherId, "chat:message", live);
    pushTo(me, "chat:message", live);
    return dto;
  }

  /** The conversation was opened: what the other wrote is read. Both are told, so the writer sees "Seen". Answers with all still unread. */
  static async read(tenantId: string, me: string, otherId: string): Promise<{ unread: number }> {
    const { school } = await schoolOf(tenantId);
    const done = await ChatMessage.updateMany({ tenantId: school, toId: asId(me), fromId: asId(otherId), readAt: null }, { $set: { readAt: new Date() } });
    const answer = await ChatService.unread(tenantId, me);
    if (done.modifiedCount > 0) {
      pushTo(me, "chat:read", { by: me, with: otherId });
      pushTo(otherId, "chat:read", { by: me, with: otherId });
    }
    return answer;
  }
}
