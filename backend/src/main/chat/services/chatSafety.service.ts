import { Types } from "mongoose";
import { pushTo } from "../../../realtime/socket";
import { ApiError } from "../../../utils/ApiError";
import { SchoolLogs } from "../../monitoring/services/schoolLog.service";
import { NotificationService } from "../../notifications/services/notification.service";
import { Tenant } from "../../tenants/models/Tenant";
import { notifySuperAdminsOfChatReport } from "../../tenants/services/notifications";
import { User } from "../../users/models/User";
import { REPORT_READERS, REPORT_REASONS, type ReportAction } from "../constants";
import { ChatBlock } from "../models/ChatBlock";
import { ChatMessage } from "../models/ChatMessage";
import { ChatReport, type IChatReport } from "../models/ChatReport";
import type { ReportInput } from "../schemas/chat.schemas";
import { chatSchoolOf, LOGIN_FIELDS, nameForOther, runsSchool, staffLogins, standsOf, type ChatCaller, type ChatSchool, type ChatStand } from "./chatRule";

interface ReportPerson {
  userId: string;
  name: string;
  roleLabel: string;
}

/** One report as the admin and the principal see it. */
export interface ChatReportDto {
  id: string;
  by: ReportPerson;
  who: ReportPerson;
  reason: string;
  note: string | null;
  /** What was written, and when; null for a report about the person. */
  message: { text: string; at: string } | null;
  at: string;
  /** When it was dealt with, and by whom; null while it waits. */
  doneAt: string | null;
  doneBy: string | null;
  /** The message is gone for both. */
  removed: boolean;
  /** The reported person's chat is stopped. */
  stopped: boolean;
  /** False for the admin and the principal: they write to everyone. */
  canStop: boolean;
}

/** Reports already dealt with that the list still shows. */
const DONE_SHOWN = 30;

const asId = (id: string) => new Types.ObjectId(id);

/** The open screens of these people ask for their chats again: something in them is not as it was. */
const refresh = (...userIds: string[]) => new Set(userIds).forEach((id) => pushTo(id, "chat:changed", {}));

/** The admin and the principals of the school, by login. */
const runnersOf = async (school: ChatSchool) =>
  (await User.find({ ...staffLogins(school), role: { $in: REPORT_READERS } }).select("_id").lean()).map((u) => u._id.toString());

/**
 * What keeps chat decent (docs/chat.md > Report and block). A person blocks another, hides a message from their own screen, or reports a
 * message or a person to the people who run the school, who take the message away or stop that person's chat. Google Play asks for it in every
 * app where people write to each other.
 */
export class ChatSafety {
  static async setBlocked(me: ChatCaller, other: ChatStand, blocked: boolean): Promise<void> {
    if (!other.canBlock) throw ApiError.forbidden("The admin and the principal of the school cannot be blocked. You can report them.", "CHAT_CANNOT_BLOCK");
    const { root } = await chatSchoolOf(me.tenantId);
    const row = { tenantId: root, by: asId(me.userId), who: asId(other.userId) };
    if (blocked) await ChatBlock.updateOne(row, { $setOnInsert: row }, { upsert: true });
    else await ChatBlock.deleteOne(row);
    refresh(me.userId, other.userId);
  }

  /** Takes one of their messages off my own screen, or puts it back. They are not told. */
  static async setHidden(me: ChatCaller, otherId: string, messageId: string, hidden: boolean): Promise<void> {
    const { root } = await chatSchoolOf(me.tenantId);
    const done = await ChatMessage.updateOne({ tenantId: root, _id: asId(messageId), fromId: asId(otherId), toId: asId(me.userId) }, { $set: { hiddenAt: hidden ? new Date() : null } });
    if (done.matchedCount === 0) throw ApiError.notFound("Message not found", "CHAT_MESSAGE_NOT_FOUND");
    refresh(me.userId);
  }

  /** Tells the people who run the school, never the one it is about. */
  static async report(me: ChatCaller, other: ChatStand, input: ReportInput): Promise<void> {
    const school = await chatSchoolOf(me.tenantId);
    const [by, who] = [asId(me.userId), asId(other.userId)];
    const message = input.messageId ? await ChatMessage.findOne({ tenantId: school.root, _id: asId(input.messageId), fromId: who, toId: by }).lean() : null;
    if (input.messageId && !message) throw ApiError.notFound("Message not found", "CHAT_MESSAGE_NOT_FOUND");

    const row = { tenantId: school.root, by, who, messageId: message?._id ?? null, doneAt: null };
    const kept = await ChatReport.updateOne(row, { $set: { reason: input.reason, note: input.note ?? null }, $setOnInsert: row }, { upsert: true });
    const runners = await runnersOf(school);
    refresh(...runners.filter((id) => id !== other.userId));
    // Still waiting from the last time: only its words changed, and nobody is rung twice.
    if (kept.upsertedCount === 0) return;

    const reason = REPORT_REASONS[input.reason];
    const note = input.note ?? null;
    // The platform sees in School health that there is a report, never what it says.
    void SchoolLogs.record({ tenantId: me.tenantId, kind: "activity", source: "chat", message: "A chat message or a person was reported to the school", detail: reason });
    NotificationService.later(me.tenantId, me.userId, async () => {
      const from = await nameForOther(me);
      // About the admin or the principal, the school cannot be left to look at it alone: the platform's own admins get it by email.
      if (runsSchool(other.role)) {
        const schoolName = (await Tenant.findById(school.root).select("name").lean())?.name ?? "A school";
        await notifySuperAdminsOfChatReport({ schoolName, from, about: `${other.name} (${other.roleLabel})`, reason, note, text: message?.text ?? null });
      }
      return [
        {
          kind: "chat.report",
          title: message ? `${from} reported a chat message from ${other.name}` : `${from} reported ${other.name} in chat`,
          body: [reason, note].filter(Boolean).join(" · "),
          link: "/chat?reports=1",
          to: runners.filter((id) => id !== other.userId),
        },
      ];
    });
  }

  /** The reports of the school: the ones that wait, then the last ones dealt with. One about me is not for me to read. */
  static async reports(me: ChatCaller): Promise<ChatReportDto[]> {
    const school = await chatSchoolOf(me.tenantId);
    const mine = { tenantId: school.root, who: { $ne: asId(me.userId) } };
    const [waiting, done] = await Promise.all([
      ChatReport.find({ ...mine, doneAt: null }).sort({ _id: -1 }).lean(),
      ChatReport.find({ ...mine, doneAt: { $ne: null } }).sort({ doneAt: -1 }).limit(DONE_SHOWN).lean(),
    ]);
    return ChatSafety.describe(me, school, [...waiting, ...done]);
  }

  /** Does what the admin decided and marks the report as dealt with. */
  static async act(me: ChatCaller, reportId: string, action: ReportAction): Promise<ChatReportDto> {
    const school = await chatSchoolOf(me.tenantId);
    const report = await ChatReport.findOne({ tenantId: school.root, _id: asId(reportId), who: { $ne: asId(me.userId) } }).lean();
    if (!report) throw ApiError.notFound("Report not found", "CHAT_REPORT_NOT_FOUND");
    const stop = { tenantId: school.root, by: null, who: report.who };

    if (action === "remove" || action === "restore") {
      if (!report.messageId) throw ApiError.badRequest("This report is about a person, not a message.", "CHAT_NO_MESSAGE");
      await ChatMessage.updateOne({ tenantId: school.root, _id: report.messageId }, { $set: { removedAt: action === "remove" ? new Date() : null } });
    } else if (action === "stop") {
      const who = await User.findById(report.who).select("role").lean();
      if (who && runsSchool(who.role)) throw ApiError.forbidden("The chat of the admin and the principal cannot be stopped.", "CHAT_CANNOT_STOP");
      await ChatBlock.updateOne(stop, { $setOnInsert: stop }, { upsert: true });
    } else if (action === "allow") {
      await ChatBlock.deleteOne(stop);
    }
    await ChatReport.updateOne({ tenantId: school.root, _id: report._id, doneAt: null }, { $set: { doneAt: new Date(), doneBy: asId(me.userId) } });
    refresh(report.by.toString(), report.who.toString(), ...(await runnersOf(school)));
    const now = await ChatReport.findOne({ tenantId: school.root, _id: report._id }).lean();
    return (await ChatSafety.describe(me, school, [now!]))[0];
  }

  private static async describe(me: ChatCaller, school: ChatSchool, reports: IChatReport[]): Promise<ChatReportDto[]> {
    if (reports.length === 0) return [];
    const [users, messages, stops] = await Promise.all([
      User.find({ _id: { $in: reports.flatMap((r) => [r.by, r.who, ...(r.doneBy ? [r.doneBy] : [])]) }, tenantId: { $in: school.records } }).select(LOGIN_FIELDS).lean(),
      ChatMessage.find({ tenantId: school.root, _id: { $in: reports.flatMap((r) => r.messageId ?? []) } }).lean(),
      ChatBlock.find({ tenantId: school.root, by: null, who: { $in: reports.map((r) => r.who) } }).select("who").lean(),
    ]);
    const stands = new Map((await standsOf(me, school, users, new Set())).map((s) => [s.userId, s]));
    const person = (id: Types.ObjectId): ReportPerson => {
      const stand = stands.get(id.toString());
      return { userId: id.toString(), name: stand?.name ?? "Someone who has left", roleLabel: stand?.roleLabel ?? "" };
    };
    const messageOf = new Map(messages.map((m) => [m._id.toString(), m]));
    const stopped = new Set(stops.map((b) => b.who.toString()));
    return reports.map((r) => {
      const message = r.messageId ? messageOf.get(r.messageId.toString()) : undefined;
      return {
        id: r._id.toString(),
        by: person(r.by),
        who: person(r.who),
        reason: REPORT_REASONS[r.reason],
        note: r.note,
        message: message ? { text: message.text, at: message.createdAt.toISOString() } : null,
        at: r.createdAt.toISOString(),
        doneAt: r.doneAt ? r.doneAt.toISOString() : null,
        doneBy: r.doneBy ? person(r.doneBy).name : null,
        removed: !!message?.removedAt,
        stopped: stopped.has(r.who.toString()),
        canStop: stands.get(r.who.toString())?.canBlock ?? false,
      };
    });
  }
}
