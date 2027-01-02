import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { AcademicYearService, calendarDayOf } from "../../academics/services/academicYear.service";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { ParentService } from "../../parents/services/parent.service";
import { Student } from "../../students/models/Student";
import { Enrolment } from "../../students/models/Enrolment";
import { placesOf, placeTitle, fullName } from "../../students/services/shared";
import { describeUnits } from "../../staff/services/classTeacher.service";
import { Notify } from "../../notifications/services/events";
import { User } from "../../users/models/User";
import { LeaveRequest, type ILeaveRequest, type LeaveStatus } from "../models/LeaveRequest";
import type { ApplyLeaveInput, DecideLeaveInput, LeaveQuery, RecordLeaveInput } from "../schemas/classroom.schemas";
import { sameUnit, teacherOfUser, unitsAllowing, worksOnAllClasses, type Caller } from "./access";
import { fromDay, toDay } from "./calendar.service";

export interface LeaveDto {
  id: string;
  student: { id: string; name: string; admissionNumber: string };
  label: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  appliedBy: string;
  status: LeaveStatus;
  note: string | null;
  decidedBy: { name: string; role: string } | null;
  decidedAt: string | null;
  /** Who took it back and when; null while it stands. */
  cancelledBy: string | null;
  cancelledAt: string | null;
  createdAt: string;
  /** In the school's and a teacher's inbox: whether this person may approve or reject it (a helper teacher may only look). */
  canDecide?: boolean;
}

export type { Caller };

/** The leaves not answered yet (2026-12-30, the owner): `new` until their last day has passed (the number on the Leave row), `late` after it. */
export interface LeaveCounts {
  new: number;
  late: number;
}

const NOT_FOUND = () => ApiError.notFound("Leave not found", "LEAVE_NOT_FOUND");
const DAY_MS = 24 * 60 * 60 * 1000;
/** The class or section the leave was sent for (none when the child had no class then). */
const unitOf = (l: Pick<ILeaveRequest, "classId" | "sectionId">) => (l.classId ? { classId: l.classId.toString(), sectionId: l.sectionId ? l.sectionId.toString() : null } : null);
const daysOf = (l: Pick<ILeaveRequest, "fromDate" | "toDate">) => Math.round((l.toDate.getTime() - l.fromDate.getTime()) / DAY_MS) + 1;

async function toDtos(tenantId: string, leaves: ILeaveRequest[]): Promise<LeaveDto[]> {
  const students = await Student.find({ tenantId: new Types.ObjectId(tenantId), _id: { $in: leaves.map((l) => l.studentId) } })
    .select("firstName lastName admissionNumber")
    .lean();
  const byId = new Map(students.map((s) => [s._id.toString(), s]));
  // The class or section it was sent for, named as it is shown now; the words kept with the leave stand when that is gone.
  const named = await describeUnits(
    tenantId,
    leaves.flatMap((l) => (l.classId && l.academicYearId ? [{ classId: l.classId, sectionId: l.sectionId ?? null, academicYearId: l.academicYearId }] : []))
  );
  const nameOf = new Map(named.map((u) => [`${u.ref.classId}:${u.ref.sectionId ?? ""}`, u.ref.label]));
  return leaves.map((l) => {
    const s = byId.get(l.studentId.toString());
    const takenBack = l.status === "cancelled";
    return {
      id: l._id.toString(),
      student: { id: l.studentId.toString(), name: s ? fullName(s) : "A student", admissionNumber: s?.admissionNumber ?? "" },
      label: (l.classId && nameOf.get(`${l.classId.toString()}:${l.sectionId?.toString() ?? ""}`)) || l.label,
      fromDate: toDay(l.fromDate),
      toDate: toDay(l.toDate),
      days: daysOf(l),
      reason: l.reason,
      appliedBy: l.appliedBy,
      status: l.status,
      note: l.note ?? null,
      decidedBy: l.decidedBy ? { name: l.decidedBy.name, role: l.decidedBy.role } : null,
      decidedAt: l.decidedAt ? l.decidedAt.toISOString() : null,
      // One taken back before the two were kept: nothing writes to it after, so its last change is when; which parent or teacher it was is not known.
      cancelledBy: takenBack ? l.cancelledBy ?? (l.bySchool ? "the school" : "the parent") : null,
      cancelledAt: takenBack ? (l.cancelledAt ?? l.updatedAt).toISOString() : null,
      createdAt: l.createdAt.toISOString(),
    };
  });
}

/** "Ravi Verma (Father)": the parent signed in, as the child's record names them. */
function parentWords({ guardian, student }: Awaited<ReturnType<typeof ParentService.childOf>>): string {
  return `${guardian.name} (${student.guardians.find((g) => g.guardianId.equals(guardian._id))?.relation ?? "Guardian"})`;
}

type YearDays = { startDate: Date; endDate: Date };

/** A leave is for days of the running year: not 2020, not 2099. */
export function assertInYear(year: YearDays | null, from: string, to: string) {
  if (!year) return;
  if (from >= calendarDayOf(year.startDate) && to <= calendarDayOf(year.endDate)) return;
  const say = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
  throw ApiError.badRequest("Invalid request data", "LEAVE_OUTSIDE_YEAR", [
    { path: "fromDate", message: `A leave must be on days of the running academic year (${say(year.startDate)} to ${say(year.endDate)})` },
  ]);
}

/** The child's class or section this year, or null (left, never seated, or not of this school). */
async function seatOf(tenantId: string, studentId: Types.ObjectId | string) {
  const yearId = await AcademicYearService.activeYearId(tenantId);
  if (!yearId) return null;
  return Enrolment.findOne({ tenantId: new Types.ObjectId(tenantId), studentId, academicYearId: yearId, status: "active" }).select("classId sectionId academicYearId").lean();
}

/** Whoever answers the leave of a class may also write one down there, or take such a one away. */
async function assertAnswers(tenantId: string, caller: Caller, unit: { classId: Types.ObjectId | null; sectionId: Types.ObjectId | null }) {
  if (worksOnAllClasses(caller, "leaves.decide")) return;
  const teacher = await teacherOfUser(tenantId, caller.userId);
  const units = teacher ? await unitsAllowing(tenantId, teacher._id, "leaves.decide") : [];
  if (!units.some((u) => sameUnit(u, unit))) throw ApiError.forbidden("Only the class teacher of this class or the school writes its leave.", "NOT_CLASS_TEACHER");
}

/**
 * Leave (docs/parent-teacher-flow.md, phase 2): a parent applies for their child; the child's class teacher (of the class or section the
 * child was in when it was sent) and the people who run the school see it and answer it once; the parent can take back one still waiting.
 * Whoever answers may also write down a leave a family told them about (2026-12-03): approved at once, and theirs to take away again.
 */
export class LeaveService {
  static async apply(tenantId: string, userId: string, studentId: string, input: ApplyLeaveInput): Promise<LeaveDto> {
    const family = await ParentService.childOf(tenantId, userId, studentId);
    const { guardian, student } = family;
    const school = new Types.ObjectId(tenantId);
    const year = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("_id startDate endDate").lean();
    const yearId = year?._id ?? null;
    // The app's own window only offers today and the days after.
    assertInYear(year, input.fromDate, input.toDate ?? input.fromDate);
    const place = (await placesOf(school, yearId, [student._id])).get(student._id.toString());
    const made = await LeaveRequest.create({
      tenantId: school,
      studentId: student._id,
      guardianId: guardian._id,
      academicYearId: yearId ?? null,
      classId: place ? new Types.ObjectId(place.classId) : null,
      sectionId: place?.sectionId ? new Types.ObjectId(place.sectionId) : null,
      label: place ? placeTitle(place.className, place.sectionName, place.sectionCount) : "",
      fromDate: fromDay(input.fromDate),
      toDate: fromDay(input.toDate ?? input.fromDate),
      reason: input.reason,
      appliedBy: parentWords(family),
    });
    const dto = (await toDtos(tenantId, [made.toObject()]))[0];
    // The bell says the class as the leave kept it (bell messages keep their naming).
    Notify.leaveApplied(tenantId, userId, { ...dto, label: made.label }, unitOf(made));
    return dto;
  }

  /** A leave the class teacher or the school writes down for a child: approved at once. */
  static async record(tenantId: string, caller: Caller, input: RecordLeaveInput): Promise<LeaveDto> {
    const school = new Types.ObjectId(tenantId);
    const studentId = new Types.ObjectId(input.studentId);
    const seat = await seatOf(tenantId, studentId);
    if (!seat) throw ApiError.notFound("That child is not in one of your classes.", "STUDENT_NOT_FOUND");
    await assertAnswers(tenantId, caller, { classId: seat.classId, sectionId: seat.sectionId ?? null });
    const to = input.toDate ?? input.fromDate;
    assertInYear(await AcademicYear.findOne({ _id: seat.academicYearId, tenantId: school }).select("startDate endDate").lean(), input.fromDate, to);
    const taken = await LeaveRequest.exists({ tenantId: school, studentId, status: { $in: ["pending", "approved"] }, fromDate: { $lte: fromDay(to) }, toDate: { $gte: fromDay(input.fromDate) } });
    if (taken) throw ApiError.conflict("A leave is already there for some of these days.", "LEAVE_OVERLAP");
    const [place, user] = await Promise.all([placesOf(school, seat.academicYearId, [studentId]), User.findById(caller.userId).select("name").lean()]);
    const where = place.get(input.studentId);
    const by = { name: user?.name ?? "The school", role: caller.role };
    const made = await LeaveRequest.create({
      tenantId: school,
      studentId,
      guardianId: null,
      bySchool: true,
      academicYearId: seat.academicYearId,
      classId: seat.classId,
      sectionId: seat.sectionId ?? null,
      label: where ? placeTitle(where.className, where.sectionName, where.sectionCount) : "",
      fromDate: fromDay(input.fromDate),
      toDate: fromDay(to),
      reason: input.reason,
      appliedBy: `Entered by ${by.name}`,
      status: "approved",
      decidedBy: by,
      decidedAt: new Date(),
    });
    return (await toDtos(tenantId, [made.toObject()]))[0];
  }

  /** Takes away a leave the school wrote down (it stays in the lists as cancelled). A parent's own is answered, never removed. */
  static async remove(tenantId: string, caller: Caller, id: string): Promise<LeaveDto> {
    const school = new Types.ObjectId(tenantId);
    const current = await LeaveRequest.findOne({ _id: id, tenantId: school }).lean();
    if (!current) throw NOT_FOUND();
    // The class the child sits in now (the sheet it is shown on); the leave's own for a child who has no seat any more.
    const seat = await seatOf(tenantId, current.studentId);
    await assertAnswers(tenantId, caller, seat ? { classId: seat.classId, sectionId: seat.sectionId ?? null } : current);
    if (!current.bySchool) throw ApiError.conflict("Only a leave the school entered can be taken away.", "LEAVE_NOT_REMOVABLE");
    const user = await User.findById(caller.userId).select("name").lean();
    const takenBack = { status: "cancelled" as const, cancelledBy: user?.name ?? "the school", cancelledAt: new Date() };
    const updated = await LeaveRequest.findOneAndUpdate({ _id: current._id, tenantId: school, status: "approved" }, { $set: takenBack }, { new: true }).lean();
    if (!updated) throw ApiError.conflict("This leave is already taken away.", "LEAVE_DECIDED");
    return (await toDtos(tenantId, [updated]))[0];
  }

  /** The child's leaves, newest first (for their parent). */
  static async ofChild(tenantId: string, userId: string, studentId: string): Promise<{ items: LeaveDto[] }> {
    const { student } = await ParentService.childOf(tenantId, userId, studentId);
    const leaves = await LeaveRequest.find({ tenantId: new Types.ObjectId(tenantId), studentId: student._id }).sort({ createdAt: -1 }).limit(100).lean();
    return { items: await toDtos(tenantId, leaves) };
  }

  static async cancel(tenantId: string, userId: string, studentId: string, leaveId: string): Promise<LeaveDto> {
    const family = await ParentService.childOf(tenantId, userId, studentId);
    if (!Types.ObjectId.isValid(leaveId)) throw NOT_FOUND();
    const school = new Types.ObjectId(tenantId);
    const current = await LeaveRequest.findOne({ _id: leaveId, tenantId: school, studentId: family.student._id }).lean();
    if (!current) throw NOT_FOUND();
    if (current.status !== "pending") throw ApiError.conflict("This leave is already answered: it cannot be taken back.", "LEAVE_DECIDED");
    const takenBack = { status: "cancelled" as const, cancelledBy: parentWords(family), cancelledAt: new Date() };
    const updated = await LeaveRequest.findOneAndUpdate({ _id: current._id, tenantId: school, status: "pending" }, { $set: takenBack }, { new: true }).lean();
    if (!updated) throw ApiError.conflict("This leave is already answered: it cannot be taken back.", "LEAVE_DECIDED");
    const dto = (await toDtos(tenantId, [updated]))[0];
    Notify.leaveCancelled(tenantId, userId, { ...dto, label: updated.label }, unitOf(updated));
    return dto;
  }

  /** Whose leave the caller sees: every child's (the people who run the school), or their own classes'; null: nobody's. */
  private static async seenBy(tenantId: string, caller: Caller, teacherId: Types.ObjectId | null): Promise<Record<string, unknown> | null> {
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(tenantId) };
    if (worksOnAllClasses(caller, "leaves.view")) return filter;
    const units = teacherId ? await unitsAllowing(tenantId, teacherId, "leaves.view") : [];
    if (units.length === 0) return null;
    filter.$or = units.map((u) => ({ classId: u.classId, sectionId: u.sectionId }));
    return filter;
  }

  /**
   * The leaves a class teacher answers (their classes) or, for the people who run the school, every one; newest first. The new ones come with
   * the nearest day first, and the late ones with the last one gone first.
   */
  static async inbox(tenantId: string, caller: Caller, query: LeaveQuery): Promise<{ items: LeaveDto[] }> {
    const teacher = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
    const filter = await LeaveService.seenBy(tenantId, caller, teacher?._id ?? null);
    if (!filter) return { items: [] };
    if (query.status && query.status !== "all") filter.status = "pending";
    const today = fromDay(indiaNow().date);
    if (query.status === "new") filter.toDate = { $gte: today };
    if (query.status === "late") filter.toDate = { $lt: today };
    const answers = teacher ? await unitsAllowing(tenantId, teacher._id, "leaves.decide") : [];
    const leaves = await LeaveRequest.find(filter)
      .sort(query.status === "new" ? { fromDate: 1, createdAt: 1 } : query.status === "late" ? { toDate: -1, createdAt: -1 } : { createdAt: -1 })
      .limit(200)
      .lean();
    const everywhere = worksOnAllClasses(caller, "leaves.decide");
    const dtos = await toDtos(tenantId, leaves);
    return { items: dtos.map((dto, i) => ({ ...dto, canDecide: everywhere || answers.some((u) => sameUnit(u, leaves[i])) })) };
  }

  /** How many of the leaves the caller sees are not answered yet. */
  static async waiting(tenantId: string, caller: Caller): Promise<LeaveCounts> {
    const teacher = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
    const filter = await LeaveService.seenBy(tenantId, caller, teacher?._id ?? null);
    if (!filter) return { new: 0, late: 0 };
    const today = fromDay(indiaNow().date);
    const [ahead, over] = await Promise.all([
      LeaveRequest.countDocuments({ ...filter, status: "pending", toDate: { $gte: today } }),
      LeaveRequest.countDocuments({ ...filter, status: "pending", toDate: { $lt: today } }),
    ]);
    return { new: ahead, late: over };
  }

  static async decide(tenantId: string, caller: Caller, id: string, input: DecideLeaveInput): Promise<LeaveDto> {
    const school = new Types.ObjectId(tenantId);
    const current = await LeaveRequest.findOne({ _id: id, tenantId: school }).lean();
    if (!current) throw NOT_FOUND();
    const user = await User.findById(caller.userId).select("name role").lean();
    if (!worksOnAllClasses(caller, "leaves.decide")) {
      const teacher = await teacherOfUser(tenantId, caller.userId);
      const units = teacher ? await unitsAllowing(tenantId, teacher._id, "leaves.decide") : [];
      if (!units.some((u) => sameUnit(u, current))) throw ApiError.forbidden("Only the class teacher of this class or the school can answer this leave.", "NOT_CLASS_TEACHER");
    }
    if (current.status !== "pending") throw ApiError.conflict("This leave is already answered.", "LEAVE_DECIDED");
    const updated = await LeaveRequest.findOneAndUpdate(
      { _id: current._id, tenantId: school, status: "pending" },
      { $set: { status: input.status, note: input.note ?? null, decidedBy: { name: user?.name ?? "The school", role: caller.role }, decidedAt: new Date() } },
      { new: true }
    ).lean();
    if (!updated) throw ApiError.conflict("This leave is already answered.", "LEAVE_DECIDED");
    const dto = (await toDtos(tenantId, [updated]))[0];
    Notify.leaveDecided(tenantId, caller.userId, { ...dto, label: updated.label }, unitOf(updated), input.status, user?.name ?? "The school");
    return dto;
  }
}
