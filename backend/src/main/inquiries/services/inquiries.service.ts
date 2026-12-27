import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Student } from "../../students/models/Student";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { personOf } from "../../users/services/personOf";
import { WhatsAppMessages } from "../../whatsapp/services/whatsappMessages";
import { howTheyCame, INQUIRY_SOURCE_LABEL, INQUIRY_STATUS_LABEL, INQUIRY_STATUSES, MAX_FOLLOW_UPS, OPEN_STATUSES, type InquirySource, type InquiryStatus } from "../constants";
import { Inquiry, type IInquiry } from "../models/Inquiry";
import { cameBetween, PeopleInquiryService, type KindCounts } from "./people.service";
import type { CreateInquiryInput, FollowUpInput, ListQuery, UpdateInquiryInput } from "../schemas/inquiries.schemas";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const NOT_FOUND = () => ApiError.notFound("Inquiry not found", "INQUIRY_NOT_FOUND");
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CLOSED: readonly InquiryStatus[] = ["admitted", "not_interested"];

export interface InquirySummaryDto {
  id: string;
  number: string;
  parentName: string;
  mobile: string;
  childName: string;
  className: string | null;
  session: string | null;
  source: InquirySource;
  sourceLabel: string;
  status: InquiryStatus;
  statusLabel: string;
  nextFollowUp: string | null;
  /** The follow-up day has passed and the inquiry is still open. */
  overdue: boolean;
  followUpCount: number;
  lastTalk: { at: string; note: string } | null;
  createdAt: string;
}
export interface InquiryDto extends InquirySummaryDto {
  email: string | null;
  childDob: string | null;
  childGender: "male" | "female" | "other" | null;
  classId: string | null;
  previousSchool: string | null;
  notes: string | null;
  admittedStudentId: string | null;
  createdBy: string;
  followUps: { id: string; at: string; by: string; note: string; status: InquiryStatus; statusLabel: string }[];
}
export interface InquiryCounts {
  all: number;
  open: number;
  dueToday: number;
  overdue: number;
  byStatus: Record<InquiryStatus, number>;
}

function summaryOf(i: IInquiry, today: string): InquirySummaryDto {
  const last = i.followUps.at(-1);
  return {
    id: i._id.toString(),
    number: i.number,
    parentName: i.parentName,
    mobile: i.mobile,
    childName: i.childName,
    className: i.className,
    session: i.session,
    source: i.source,
    sourceLabel: INQUIRY_SOURCE_LABEL[i.source],
    status: i.status,
    statusLabel: INQUIRY_STATUS_LABEL[i.status],
    nextFollowUp: i.nextFollowUp,
    overdue: !!i.nextFollowUp && i.nextFollowUp < today && OPEN_STATUSES.includes(i.status),
    followUpCount: i.followUps.length,
    lastTalk: last ? { at: last.at.toISOString(), note: last.note } : null,
    createdAt: i.createdAt.toISOString(),
  };
}
function detailOf(i: IInquiry, today: string): InquiryDto {
  return {
    ...summaryOf(i, today),
    email: i.email,
    childDob: i.childDob,
    childGender: i.childGender,
    classId: i.classId?.toString() ?? null,
    previousSchool: i.previousSchool,
    notes: i.notes,
    admittedStudentId: i.admittedStudentId?.toString() ?? null,
    createdBy: i.createdBy.name,
    followUps: [...i.followUps].reverse().map((f) => ({ id: f._id.toString(), at: f.at.toISOString(), by: f.by.name, note: f.note, status: f.status, statusLabel: INQUIRY_STATUS_LABEL[f.status] })),
  };
}

export class InquiryService {
  /** The class asked for, by the name the school has it under (or the name typed when it has no such class). */
  private static async classFor(school: string, classId: string | null | undefined, typed: string | null | undefined): Promise<{ classId: Types.ObjectId | null; className: string | null }> {
    if (classId) {
      const found = await SchoolClass.findOne({ _id: asId(classId), tenantId: asId(school) }).select("name").lean();
      if (!found) throw ApiError.badRequest("This class is not in your school", "CLASS_NOT_FOUND");
      return { classId: found._id, className: found.name };
    }
    return { classId: null, className: typed ?? null };
  }

  static async exists(school: string, id: string): Promise<void> {
    if (!(await Inquiry.exists({ _id: asId(id), tenantId: asId(school) }))) throw NOT_FOUND();
  }

  static async counts(school: string): Promise<InquiryCounts> {
    const today = todayInIndia();
    const tenantId = asId(school);
    const [rows, dueToday, overdue] = await Promise.all([
      Inquiry.aggregate<{ _id: InquiryStatus; n: number }>([{ $match: { tenantId } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
      Inquiry.countDocuments({ tenantId, status: { $in: OPEN_STATUSES }, nextFollowUp: today }),
      Inquiry.countDocuments({ tenantId, status: { $in: OPEN_STATUSES }, nextFollowUp: { $lt: today } }),
    ]);
    const byStatus = Object.fromEntries(INQUIRY_STATUSES.map((s) => [s, rows.find((r) => r._id === s)?.n ?? 0])) as Record<InquiryStatus, number>;
    const open = OPEN_STATUSES.reduce((sum, s) => sum + byStatus[s], 0);
    return { all: INQUIRY_STATUSES.reduce((sum, s) => sum + byStatus[s], 0), open, dueToday, overdue, byStatus };
  }

  static async list(school: string, q: ListQuery): Promise<{ items: InquirySummaryDto[]; total: number; page: number; hasMore: boolean; counts: InquiryCounts & { kinds: KindCounts } }> {
    const today = todayInIndia();
    const filter: Record<string, unknown> = { tenantId: asId(school) };
    if (q.status === "open") filter.status = { $in: OPEN_STATUSES };
    else if (q.status) filter.status = q.status;
    if (q.due) {
      filter.status = { $in: OPEN_STATUSES };
      filter.nextFollowUp = q.due === "today" ? today : q.due === "overdue" ? { $lt: today } : { $gt: today };
    }
    if (q.from && q.to) filter.createdAt = cameBetween(q.from, q.to);
    if (q.search) {
      const rx = new RegExp(escape(q.search), "i");
      filter.$or = [{ parentName: rx }, { childName: rx }, { mobile: rx }, { number: rx }];
    }
    const sort: Record<string, 1 | -1> = q.due ? { nextFollowUp: 1, seq: 1 } : { seq: -1 };
    const [rows, total, counts, kinds] = await Promise.all([
      Inquiry.find(filter)
        .sort(sort)
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .lean(),
      Inquiry.countDocuments(filter),
      InquiryService.counts(school),
      // How many teachers, staff and others came: the numbers on the page's other tabs.
      PeopleInquiryService.kindCounts(school),
    ]);
    return { items: rows.map((r) => summaryOf(r as IInquiry, today)), total, page: q.page, hasMore: q.page * q.limit < total, counts: { ...counts, kinds } };
  }

  static async get(school: string, id: string): Promise<InquiryDto> {
    const found = await Inquiry.findOne({ _id: asId(id), tenantId: asId(school) }).lean();
    if (!found) throw NOT_FOUND();
    return detailOf(found as IInquiry, todayInIndia());
  }

  static async create(school: string, userId: string, input: CreateInquiryInput): Promise<InquiryDto> {
    const tenantId = asId(school);
    const twin = await Inquiry.findOne({
      tenantId,
      mobile: input.mobile,
      childName: new RegExp(`^${escape(input.childName)}$`, "i"),
      status: { $in: OPEN_STATUSES },
    })
      .select("number")
      .lean();
    if (twin) throw ApiError.conflict(`This child already has an open inquiry (${twin.number}).`, "INQUIRY_EXISTS", { id: twin._id.toString(), number: twin.number });
    const asked = await InquiryService.classFor(school, input.classId, input.className);
    const by = await personOf(userId);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const last = await Inquiry.findOne({ tenantId }).sort({ seq: -1 }).select("seq").lean();
      const seq = (last?.seq ?? 0) + 1;
      try {
        const made = await Inquiry.create({
          tenantId,
          seq,
          number: `INQ-${String(seq).padStart(4, "0")}`,
          parentName: input.parentName,
          mobile: input.mobile,
          email: input.email ?? null,
          childName: input.childName,
          childDob: input.childDob ?? null,
          childGender: input.childGender ?? null,
          ...asked,
          session: input.session ?? null,
          previousSchool: input.previousSchool ?? null,
          source: input.source,
          notes: input.notes ?? null,
          nextFollowUp: input.nextFollowUp ?? null,
          createdBy: by,
        });
        return detailOf(made.toObject() as IInquiry, todayInIndia());
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
      }
    }
    throw ApiError.conflict("Many inquiries were written at once. Please try again.", "INQUIRY_BUSY");
  }

  static async update(school: string, id: string, input: UpdateInquiryInput): Promise<InquiryDto> {
    const set: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      if (key === "classId" || key === "className") continue;
      set[key] = value ?? null;
    }
    if (input.classId !== undefined || input.className !== undefined) {
      Object.assign(set, await InquiryService.classFor(school, input.classId, input.className));
    }
    if (input.status && CLOSED.includes(input.status) && input.nextFollowUp === undefined) set.nextFollowUp = null;
    const changed = await Inquiry.findOneAndUpdate({ _id: asId(id), tenantId: asId(school) }, { $set: set }, { new: true, runValidators: true }).lean();
    if (!changed) throw NOT_FOUND();
    return detailOf(changed as IInquiry, todayInIndia());
  }

  /** A talk with the family: what was said, the status after it, and the next day to ring. */
  static async addFollowUp(school: string, userId: string, id: string, input: FollowUpInput): Promise<InquiryDto> {
    const current = await Inquiry.findOne({ _id: asId(id), tenantId: asId(school) }).select("status followUps").lean();
    if (!current) throw NOT_FOUND();
    if (current.followUps.length >= MAX_FOLLOW_UPS) throw ApiError.badRequest(`An inquiry keeps up to ${MAX_FOLLOW_UPS} follow-ups.`, "TOO_MANY_FOLLOW_UPS");
    // A "New" inquiry that has been talked about is a follow-up from now on.
    const status = input.status ?? (current.status === "new" ? "follow_up" : current.status);
    const set: Record<string, unknown> = { status };
    if (input.nextFollowUp !== undefined) set.nextFollowUp = input.nextFollowUp;
    if (CLOSED.includes(status)) set.nextFollowUp = null;
    const entry = { _id: new Types.ObjectId(), at: new Date(), by: await personOf(userId), note: input.note, status };
    const changed = await Inquiry.findOneAndUpdate({ _id: asId(id), tenantId: asId(school) }, { $set: set, $push: { followUps: entry } }, { new: true }).lean();
    if (!changed) throw NOT_FOUND();
    return detailOf(changed as IInquiry, todayInIndia());
  }

  /** Thanks the family on WhatsApp, with the inquiry's number, when the school presses the button. Gives the number it went to, or says why it did not go. */
  static async sendOnWhatsApp(school: string, id: string): Promise<{ mobile: string }> {
    const i = await Inquiry.findOne({ _id: asId(id), tenantId: asId(school) }).select("mobile parentName source number childName className status").lean();
    if (!i) throw NOT_FOUND();
    // The message says the school will get back to them.
    if (CLOSED.includes(i.status)) throw ApiError.conflict("This inquiry is closed, so the thank-you is not sent.", "INQUIRY_CLOSED");
    return WhatsAppMessages.inquiryNow(school, id, { mobile: i.mobile, parentName: i.parentName, how: howTheyCame(i.source), number: i.number, childName: i.childName, className: i.className });
  }

  /** The child was admitted: the inquiry points at the student and is closed as Admitted. */
  static async markAdmitted(school: string, userId: string, id: string, studentId: string): Promise<InquiryDto> {
    const student = await Student.findOne({ _id: asId(studentId), tenantId: asId(school) }).select("_id").lean();
    if (!student) throw ApiError.badRequest("This student is not in your school", "STUDENT_NOT_FOUND");
    const entry = { _id: new Types.ObjectId(), at: new Date(), by: await personOf(userId), note: "Admitted to the school", status: "admitted" as const };
    const changed = await Inquiry.findOneAndUpdate(
      { _id: asId(id), tenantId: asId(school) },
      { $set: { status: "admitted", nextFollowUp: null, admittedStudentId: student._id }, $push: { followUps: entry } },
      { new: true }
    ).lean();
    if (!changed) throw NOT_FOUND();
    return detailOf(changed as IInquiry, todayInIndia());
  }
}
