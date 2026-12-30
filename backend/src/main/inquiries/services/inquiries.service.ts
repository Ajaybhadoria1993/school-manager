import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Guardian } from "../../students/models/Guardian";
import { GuardianService } from "../../students/services/guardian.service";
import { Student } from "../../students/models/Student";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { personOf } from "../../users/services/personOf";
import { WhatsAppMessages } from "../../whatsapp/services/whatsappMessages";
import { howTheyCame, INQUIRY_SOURCE_LABEL, INQUIRY_STATUS_LABEL, INQUIRY_STATUSES, MAX_FOLLOW_UPS, OPEN_STATUSES, type InquirySource, type InquiryStatus } from "../constants";
import { Inquiry, type IInquiry, type IInquiryChild } from "../models/Inquiry";
import { cameBetween, PeopleInquiryService, type KindCounts } from "./people.service";
import type { CreateInquiryInput, FollowUpInput, InquiryChildInput, ListQuery, UpdateInquiryInput } from "../schemas/inquiries.schemas";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const NOT_FOUND = () => ApiError.notFound("Inquiry not found", "INQUIRY_NOT_FOUND");
/** Not one of this inquiry's children. */
const NO_SUCH_CHILD = () => ApiError.badRequest("This child is not on the inquiry", "INQUIRY_CHILD_NOT_FOUND");
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CLOSED: readonly InquiryStatus[] = ["admitted", "not_interested"];

/** "Aarav, Anaya": the children as one line (a list row, the dashboard, the WhatsApp message). */
export const namesOf = (children: Pick<IInquiryChild, "name">[]) => children.map((c) => c.name).join(", ");
/** The classes asked for, in the children's order ("Class 3, Not decided yet"); null when none is chosen yet. */
export const classesOf = (children: Pick<IInquiryChild, "className">[]) =>
  children.some((c) => c.className) ? children.map((c) => c.className || "Not decided yet").join(", ") : null;

export interface InquirySummaryDto {
  id: string;
  number: string;
  parentName: string;
  mobile: string;
  /** The children's names as one line ("Aarav, Anaya") and their classes in the same order: what a row shows. */
  childName: string;
  className: string | null;
  /** Each child, and whether they are admitted. */
  children: { id: string; name: string; className: string | null; admitted: boolean }[];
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
export interface InquiryChildDto {
  id: string;
  name: string;
  dob: string | null;
  gender: "male" | "female" | "other" | null;
  classId: string | null;
  className: string | null;
  previousSchool: string | null;
  admittedStudentId: string | null;
}
/**
 * The family as a child of theirs was admitted (2026-12-29, the owner: "Admit me parent ki details bhari hui"): the next child's admission starts
 * with these parents and this address. null until one of the children is admitted.
 */
export interface InquiryFamilyDto {
  name: string;
  guardians: { mobile: string; relation: string; isPrimary: boolean }[];
  address: { line1: string | null; line2: string | null; city: string | null; state: string | null; pincode: string | null };
}
export interface InquiryDto extends Omit<InquirySummaryDto, "children"> {
  email: string | null;
  children: InquiryChildDto[];
  family: InquiryFamilyDto | null;
  notes: string | null;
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
    childName: namesOf(i.children),
    className: classesOf(i.children),
    children: i.children.map((c) => ({ id: c._id.toString(), name: c.name, className: c.className, admitted: !!c.admittedStudentId })),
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
function detailOf(i: IInquiry, today: string, family: InquiryFamilyDto | null): InquiryDto {
  return {
    ...summaryOf(i, today),
    email: i.email,
    children: i.children.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      dob: c.dob,
      gender: c.gender,
      classId: c.classId?.toString() ?? null,
      className: c.className,
      previousSchool: c.previousSchool,
      admittedStudentId: c.admittedStudentId?.toString() ?? null,
    })),
    family,
    notes: i.notes,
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

  /**
   * The children as they are to be kept, each one's class looked up in the school. `kept` are the inquiry's own (a change): a child sent with
   * its id keeps its admission; one left out is taken off, never one who is admitted (they point at their student).
   */
  private static async childrenFor(school: string, input: InquiryChildInput[], kept: IInquiryChild[] = []): Promise<IInquiryChild[]> {
    const byId = new Map(kept.map((c) => [c._id.toString(), c]));
    const list: IInquiryChild[] = [];
    for (const c of input) {
      const was = c.id ? byId.get(c.id) : undefined;
      if (c.id && !was) throw NO_SUCH_CHILD();
      const asked = await InquiryService.classFor(school, c.classId, c.className);
      list.push({
        _id: was?._id ?? new Types.ObjectId(),
        name: c.name,
        dob: c.dob ?? null,
        gender: c.gender ?? null,
        ...asked,
        previousSchool: c.previousSchool ?? null,
        admittedStudentId: was?.admittedStudentId ?? null,
        admittedAt: was?.admittedAt ?? null,
      });
    }
    const ids = list.map((c) => c._id.toString());
    if (new Set(ids).size !== ids.length) throw ApiError.badRequest("A child is on the list twice", "INQUIRY_CHILD_TWICE");
    const gone = kept.find((c) => c.admittedStudentId && !ids.includes(c._id.toString()));
    if (gone) throw ApiError.conflict(`${gone.name} is admitted, so they stay on the inquiry.`, "INQUIRY_CHILD_ADMITTED");
    return list;
  }

  /** One family, one child, one open inquiry: a child of this number already on another open inquiry is refused, naming it. */
  private static async twinOf(tenantId: Types.ObjectId, mobile: string, names: string[], notId?: Types.ObjectId): Promise<void> {
    if (names.length === 0) return;
    const patterns = names.map((n) => new RegExp("^" + escape(n) + "$", "i"));
    const twin = await Inquiry.findOne({ tenantId, mobile, "children.name": { $in: patterns }, status: { $in: OPEN_STATUSES }, ...(notId ? { _id: { $ne: notId } } : {}) })
      .select("number children.name")
      .lean();
    if (!twin) return;
    const name = twin.children.find((c) => patterns.some((p) => p.test(c.name)))?.name ?? names[0];
    throw ApiError.conflict(`${name} already has an open inquiry (${twin.number}).`, "INQUIRY_EXISTS", { id: twin._id.toString(), number: twin.number });
  }

  /** The parents and the address of the first admitted child, for the next child's admission. */
  private static async familyOf(school: string, children: IInquiryChild[]): Promise<InquiryFamilyDto | null> {
    const studentId = children.find((c) => c.admittedStudentId)?.admittedStudentId;
    if (!studentId) return null;
    const student = await Student.findOne({ _id: studentId, tenantId: asId(school) }).select("firstName lastName address guardians").lean();
    if (!student) return null;
    const people = await Guardian.find({ _id: { $in: student.guardians.map((g) => g.guardianId) }, tenantId: asId(school) }).select("mobile").lean();
    const mobileOf = new Map(people.map((g) => [g._id.toString(), g.mobile]));
    return {
      name: [student.firstName, student.lastName].filter(Boolean).join(" "),
      guardians: student.guardians.flatMap((g) => {
        const mobile = mobileOf.get(g.guardianId.toString());
        return mobile ? [{ mobile, relation: g.relation, isPrimary: g.isPrimary }] : [];
      }),
      address: {
        line1: student.address?.line1 ?? null,
        line2: student.address?.line2 ?? null,
        city: student.address?.city ?? null,
        state: student.address?.state ?? null,
        pincode: student.address?.pincode ?? null,
      },
    };
  }

  /** One inquiry as its page shows it: with the family once a child is admitted. */
  private static async shown(school: string, i: IInquiry): Promise<InquiryDto> {
    return detailOf(i, todayInIndia(), await InquiryService.familyOf(school, i.children));
  }

  /**
   * The children of this number who study in the school now (2026-12-30, the owner: "bhai behan pehle se school me"): the desk sees it as the
   * family's number is typed, for a sibling's concession and to know the family. Only this school's parents; a child who left is not named.
   */
  static async studyingHere(school: string, mobile: string): Promise<{ children: { name: string; className: string | null }[] }> {
    const parent = await GuardianService.lookup(school, mobile);
    const children = (parent?.children ?? [])
      .filter((c) => !c.inactive)
      .map((c) => ({ name: c.name, className: c.className ? (c.sectionName && c.sectionCount > 1 ? `${c.className} ${c.sectionName}` : c.className) : null }));
    return { children };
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
      filter.$or = [{ parentName: rx }, { "children.name": rx }, { mobile: rx }, { number: rx }];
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
    return InquiryService.shown(school, found as IInquiry);
  }

  static async create(school: string, userId: string, input: CreateInquiryInput): Promise<InquiryDto> {
    const tenantId = asId(school);
    await InquiryService.twinOf(tenantId, input.mobile, input.children.map((c) => c.name));
    const children = await InquiryService.childrenFor(school, input.children);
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
          children,
          session: input.session ?? null,
          source: input.source,
          notes: input.notes ?? null,
          nextFollowUp: input.nextFollowUp ?? null,
          createdBy: by,
        });
        return detailOf(made.toObject() as IInquiry, todayInIndia(), null);
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
      }
    }
    throw ApiError.conflict("Many inquiries were written at once. Please try again.", "INQUIRY_BUSY");
  }

  static async update(school: string, id: string, input: UpdateInquiryInput): Promise<InquiryDto> {
    const set: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      if (key === "children") continue;
      set[key] = value ?? null;
    }
    if (input.children) {
      const current = await Inquiry.findOne({ _id: asId(id), tenantId: asId(school) }).select("mobile children").lean();
      if (!current) throw NOT_FOUND();
      const children = await InquiryService.childrenFor(school, input.children, current.children);
      // A child newly written (or renamed) may not be on another open inquiry of this family.
      const before = new Set(current.children.map((c) => c.name.toLowerCase()));
      const added = children.filter((c) => !before.has(c.name.toLowerCase())).map((c) => c.name);
      await InquiryService.twinOf(asId(school), input.mobile ?? current.mobile, added, current._id);
      set.children = children;
    }
    if (input.status && CLOSED.includes(input.status) && input.nextFollowUp === undefined) set.nextFollowUp = null;
    const changed = await Inquiry.findOneAndUpdate({ _id: asId(id), tenantId: asId(school) }, { $set: set }, { new: true, runValidators: true }).lean();
    if (!changed) throw NOT_FOUND();
    return InquiryService.shown(school, changed as IInquiry);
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
    return InquiryService.shown(school, changed as IInquiry);
  }

  /** Thanks the family on WhatsApp, with the inquiry's number, when the school presses the button. Gives the number it went to, or says why it did not go. */
  static async sendOnWhatsApp(school: string, id: string): Promise<{ mobile: string }> {
    const i = await Inquiry.findOne({ _id: asId(id), tenantId: asId(school) }).select("mobile parentName source number children status").lean();
    if (!i) throw NOT_FOUND();
    // The message says the school will get back to them.
    if (CLOSED.includes(i.status)) throw ApiError.conflict("This inquiry is closed, so the thank-you is not sent.", "INQUIRY_CLOSED");
    // Every child the family asked about, and their classes in the same order (2026-12-29).
    return WhatsAppMessages.inquiryNow(school, id, { mobile: i.mobile, parentName: i.parentName, how: howTheyCame(i.source), number: i.number, childName: namesOf(i.children), className: classesOf(i.children) });
  }

  /**
   * A child was admitted: that child points at the student, and the talks say so. Once every child of the inquiry is admitted it is closed as
   * Admitted; until then its status stays (the family is still being talked to about the others). `childId` may be left out while only one
   * child is still to be admitted.
   */
  static async markAdmitted(school: string, userId: string, id: string, studentId: string, childId?: string): Promise<InquiryDto> {
    const current = await Inquiry.findOne({ _id: asId(id), tenantId: asId(school) }).select("status children").lean();
    if (!current) throw NOT_FOUND();
    const student = await Student.findOne({ _id: asId(studentId), tenantId: asId(school) }).select("_id").lean();
    if (!student) throw ApiError.badRequest("This student is not in your school", "STUDENT_NOT_FOUND");
    const waiting = current.children.filter((c) => !c.admittedStudentId);
    if (!childId && waiting.length === 0) throw ApiError.conflict("Every child on this inquiry is already admitted.", "INQUIRY_CHILD_ADMITTED");
    const child = childId ? current.children.find((c) => c._id.toString() === childId) : waiting.length === 1 ? waiting[0] : undefined;
    if (!child) throw childId ? NO_SUCH_CHILD() : ApiError.badRequest("Choose which child was admitted", "INQUIRY_CHILD_REQUIRED");
    if (child.admittedStudentId) throw ApiError.conflict(`${child.name} is already admitted.`, "INQUIRY_CHILD_ADMITTED");
    if (current.children.some((c) => c.admittedStudentId?.equals(student._id))) {
      throw ApiError.conflict("This student is already one of the inquiry's children.", "INQUIRY_STUDENT_TAKEN");
    }
    const all = waiting.length === 1;
    const status: InquiryStatus = all ? "admitted" : current.status;
    const note = current.children.length === 1 ? "Admitted to the school" : `${child.name} admitted to the school`;
    const entry = { _id: new Types.ObjectId(), at: new Date(), by: await personOf(userId), note, status };
    const changed = await Inquiry.findOneAndUpdate(
      // The child is still waiting as the change is made: two admissions at once cannot both take them.
      { _id: current._id, tenantId: asId(school), children: { $elemMatch: { _id: child._id, admittedStudentId: null } } },
      {
        $set: { "children.$.admittedStudentId": student._id, "children.$.admittedAt": entry.at, status, ...(all ? { nextFollowUp: null } : {}) },
        $push: { followUps: entry },
      },
      { new: true }
    ).lean();
    if (!changed) throw ApiError.conflict(`${child.name} is already admitted.`, "INQUIRY_CHILD_ADMITTED");
    // Two children admitted at the same moment each saw the other still waiting: the last one closes the inquiry.
    if (!all && changed.children.every((c) => c.admittedStudentId)) {
      const closed = await Inquiry.findOneAndUpdate({ _id: current._id, tenantId: asId(school) }, { $set: { status: "admitted", nextFollowUp: null } }, { new: true }).lean();
      if (closed) return InquiryService.shown(school, closed as IInquiry);
    }
    return InquiryService.shown(school, changed as IInquiry);
  }
}
