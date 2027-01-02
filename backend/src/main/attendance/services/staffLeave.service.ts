import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { assertInYear, type LeaveCounts } from "../../classroom/services/leave.service";
import { Notify, dayRange } from "../../notifications/services/events";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { staffRoleLabel } from "../../staff/constants";
import { AttendanceCover } from "../../timetable/models/AttendanceCover";
import { Substitution } from "../../timetable/models/Substitution";
import { User } from "../../users/models/User";
import { StaffLeave, type IStaffLeave, type StaffLeaveKind, type StaffLeaveStatus } from "../models/StaffLeave";
import type { ApplyStaffLeaveInput, DecideStaffLeaveInput, StaffLeaveQuery } from "../schemas/attendance.schemas";
import { eachDay } from "./schoolDays";
import { sidesOfSchool } from "../../tenants/services/schoolSides";
import { copyLeave, siblingsOf } from "./sharedPerson";

/**
 * The leave of the teachers and the staff (2026-11-24). A person applies from their own login (today or days to come, with a reason); the school
 * answers (approve or decline, either with a note); an approved leave makes the person "on leave" for those days (attendance reads Leave, the arrangement page
 * lists their periods). The person can take a leave back: a waiting one, or an approved one that has not begun (its arrangements go with it).
 *
 * One nobody answered in time (2026-12-30, the owner: "leave kal ki hai to parso uska count hat jayega aur pending me chali jayegi") is `late` once
 * its last day has passed: it is off the count, stays Pending, and can still be approved or declined.
 */

export interface StaffLeaveDto {
  id: string;
  kind: StaffLeaveKind;
  personId: string;
  name: string;
  roleLabel: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  status: StaffLeaveStatus;
  note: string | null;
  decidedBy: { name: string; role: string } | null;
  decidedAt: string | null;
  /** Who took it back and when; null while it stands. */
  cancelledBy: string | null;
  cancelledAt: string | null;
  createdAt: string;
  /** The person can take it back (their own list): waiting, or approved and not begun. */
  canCancel: boolean;
  /** On the school's list, of one not answered yet: the others of the same kind who are on leave, or asked for it, on any of its days. */
  others?: OtherLeave[];
}

export interface OtherLeave {
  id: string;
  name: string;
  fromDate: string;
  toDate: string;
  status: "approved" | "pending";
}

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const DAY_MS = 24 * 60 * 60 * 1000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
const NOT_FOUND = () => ApiError.notFound("Leave not found", "LEAVE_NOT_FOUND");
/** Who is on the staff's sheet: the same as the staff's attendance (active, and not teaching: one who also teaches signs in as a teacher). */
const STAFF_ON_SHEET = { status: "active" } as const;

/** "25 Nov", "25 Nov to 27 Nov". */
const whenWords = (l: Pick<IStaffLeave, "fromDate" | "toDate">) => dayRange(l.fromDate, l.toDate);

function toDto(l: IStaffLeave, today: string): StaffLeaveDto {
  const takenBack = l.status === "cancelled";
  return {
    id: l._id.toString(),
    kind: l.kind,
    personId: (l.kind === "teacher" ? l.teacherId : l.staffMemberId)!.toString(),
    name: l.personName,
    roleLabel: l.roleLabel,
    fromDate: l.fromDate,
    toDate: l.toDate,
    days: daysBetween(l.fromDate, l.toDate),
    reason: l.reason,
    status: l.status,
    note: l.note ?? null,
    decidedBy: l.decidedBy ? { name: l.decidedBy.name, role: l.decidedBy.role } : null,
    decidedAt: l.decidedAt ? l.decidedAt.toISOString() : null,
    // Only the person takes back their own leave, and nothing writes to it after: an older one without the two fields is still said right.
    cancelledBy: takenBack ? l.cancelledBy ?? l.personName : null,
    cancelledAt: takenBack ? (l.cancelledAt ?? l.updatedAt).toISOString() : null,
    createdAt: l.createdAt.toISOString(),
    canCancel: l.status === "pending" || (l.status === "approved" && l.fromDate > today),
  };
}

export class StaffLeaveService {
  /** Whose login this is: a teacher's (the role teacher) or a staff member's (any other). Anyone else is refused. */
  private static async personOf(tenantId: string, caller: { userId: string; role: string }) {
    const school = asId(tenantId);
    if (caller.role === "teacher") {
      const teacher = await Teacher.findOne({ tenantId: school, userId: asId(caller.userId), isActive: true }).select("name").lean();
      if (!teacher) throw ApiError.forbidden("This login is not a teacher's", "FORBIDDEN");
      return { kind: "teacher" as const, teacherId: teacher._id, staffMemberId: null, name: teacher.name, roleLabel: "Teacher" };
    }
    const staff = await StaffMember.findOne({ tenantId: school, userId: asId(caller.userId), ...STAFF_ON_SHEET }).select("name role roleOther teacherId").lean();
    if (!staff) throw ApiError.forbidden("This login is not a staff member's", "NOT_STAFF_MEMBER");
    // One who teaches and keeps their own login is away as a teacher: their periods need someone, and both sheets show it.
    if (staff.teacherId) return { kind: "teacher" as const, teacherId: staff.teacherId, staffMemberId: null, name: staff.name, roleLabel: staffRoleLabel(staff.role, staff.roleOther) };
    return { kind: "staff" as const, teacherId: null, staffMemberId: staff._id, name: staff.name, roleLabel: staffRoleLabel(staff.role, staff.roleOther) };
  }

  /** The person's own applications, newest first. */
  static async mine(tenantId: string, caller: { userId: string; role: string }): Promise<{ items: StaffLeaveDto[] }> {
    await StaffLeaveService.personOf(tenantId, caller);
    const today = indiaNow().date;
    const items = await StaffLeave.find({ tenantId: asId(tenantId), userId: asId(caller.userId) }).sort({ createdAt: -1 }).limit(100).lean();
    return { items: items.map((l) => toDto(l as IStaffLeave, today)) };
  }

  /** A person applies for today or days to come. Their own waiting or approved leaves cannot overlap it. The people who run the school are told. */
  static async apply(tenantId: string, caller: { userId: string; role: string }, input: ApplyStaffLeaveInput): Promise<StaffLeaveDto> {
    const person = await StaffLeaveService.personOf(tenantId, caller);
    const today = indiaNow().date;
    const toDate = input.toDate ?? input.fromDate;
    if (input.fromDate < today) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "fromDate", message: "Choose today or a day to come" }]);
    const yearId = await AcademicYearService.activeYearId(tenantId);
    if (!yearId) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    // A leave is for days of the running year, like a student's: 2099 is a wrong year picked.
    assertInYear(await AcademicYear.findOne({ _id: yearId, tenantId: asId(tenantId) }).select("startDate endDate").lean(), input.fromDate, toDate);
    const clash = await StaffLeave.findOne({
      tenantId: asId(tenantId),
      userId: asId(caller.userId),
      status: { $in: ["pending", "approved"] },
      fromDate: { $lte: toDate },
      toDate: { $gte: input.fromDate },
    })
      .select("fromDate toDate")
      .lean();
    if (clash) throw ApiError.conflict(`You already have a leave for ${whenWords(clash)}.`, "LEAVE_OVERLAP");
    const made = await StaffLeave.create({
      tenantId,
      academicYearId: yearId,
      kind: person.kind,
      teacherId: person.teacherId,
      staffMemberId: person.staffMemberId,
      userId: caller.userId,
      personName: person.name,
      roleLabel: person.roleLabel,
      fromDate: input.fromDate,
      toDate,
      reason: input.reason,
    });
    Notify.staffLeaveApplied(tenantId, caller.userId, { kind: person.kind, personName: person.name, roleLabel: person.roleLabel, when: whenWords(made), reason: input.reason });
    if (person.teacherId) Notify.teacherAway(tenantId, caller.userId, { teacherId: person.teacherId.toString(), title: `${person.name} asked for leave`, when: whenWords(made) });
    const personId = (person.teacherId ?? person.staffMemberId)!;
    for (const other of await siblingsOf(person.kind, tenantId, personId)) {
      await copyLeave(person.kind, { tenantId, personId }, other, made._id);
      if (person.teacherId) Notify.teacherAway(other.tenantId, caller.userId, { teacherId: other.personId.toString(), title: `${person.name} asked for leave`, when: whenWords(made) });
    }
    return toDto(made.toObject() as IStaffLeave, today);
  }

  /**
   * The person takes a leave back: a waiting one at any time, an approved one until it begins (then they ask the school). An approved one that is taken
   * back lets go of the substitutes put in for those days (they hear it) and tells the school.
   */
  static async cancelMine(tenantId: string, caller: { userId: string; role: string }, id: string): Promise<StaffLeaveDto> {
    await StaffLeaveService.personOf(tenantId, caller);
    const leave = await StaffLeave.findOne({ _id: asId(id), tenantId: asId(tenantId), userId: asId(caller.userId) }).lean();
    if (!leave) throw NOT_FOUND();
    const today = indiaNow().date;
    if (leave.status === "declined" || leave.status === "cancelled") throw ApiError.conflict(`This leave is already ${leave.status}.`, "LEAVE_ANSWERED");
    if (leave.status === "approved" && leave.fromDate <= today) throw ApiError.conflict("This leave has begun: ask the school to change it.", "LEAVE_BEGUN");
    const takenBack = { status: "cancelled" as const, cancelledBy: leave.personName, cancelledAt: new Date() };
    const after = await StaffLeave.findOneAndUpdate({ _id: leave._id, tenantId: asId(tenantId), status: leave.status }, { $set: takenBack }, { new: true }).lean();
    if (!after) throw ApiError.conflict("This leave was just answered: look at it again.", "LEAVE_ANSWERED");
    if (leave.teacherId) Notify.teacherAway(tenantId, caller.userId, { teacherId: leave.teacherId.toString(), title: `${leave.personName} took back a leave`, when: whenWords(leave) });
    if (leave.status === "approved") {
      Notify.staffLeaveCancelled(tenantId, caller.userId, { kind: leave.kind, personName: leave.personName, roleLabel: leave.roleLabel, when: whenWords(leave) });
      await StaffLeaveService.letGoOfSubstitutes(tenantId, caller.userId, leave as IStaffLeave);
    }
    for (const copy of await StaffLeaveService.copiesOf(tenantId, leave as IStaffLeave)) {
      await StaffLeave.updateOne({ _id: copy._id, tenantId: copy.tenantId }, { $set: takenBack });
      if (leave.status === "approved") await StaffLeaveService.letGoOfSubstitutes(copy.tenantId.toString(), caller.userId, copy);
    }
    return toDto(after as IStaffLeave, today);
  }

  /** The same leave on the person's other sides (none for a person of one side). */
  static async copiesOf(tenantId: string, leave: IStaffLeave): Promise<IStaffLeave[]> {
    if (!leave.sharedId) return [];
    const others = (await sidesOfSchool(tenantId)).filter((side) => side.id.toString() !== tenantId);
    const found = await Promise.all(others.map((side) => StaffLeave.find({ tenantId: side.id, sharedId: leave.sharedId }).lean()));
    return found.flat() as IStaffLeave[];
  }

  /** The arrangements made for a teacher's leave days go when the leave is taken back; each substitute is told. */
  private static async letGoOfSubstitutes(tenantId: string, actorId: string, leave: IStaffLeave): Promise<void> {
    if (leave.kind !== "teacher" || !leave.teacherId) return;
    const school = asId(tenantId);
    // A period given away for one day (`planned`) was not made for the leave: it stays.
    const where = { tenantId: school, absentTeacherId: leave.teacherId, date: { $gte: leave.fromDate, $lte: leave.toDate }, planned: { $ne: true } };
    const [made, covers] = await Promise.all([
      Substitution.find(where).select("substituteTeacherId date").lean(),
      // The class's student attendance given to someone else for those days (2026-11-24) goes back to its class teacher too.
      AttendanceCover.find({ tenantId: school, absentTeacherId: leave.teacherId, date: { $gte: leave.fromDate, $lte: leave.toDate } }).select("coverTeacherId date").lean(),
    ]);
    if (made.length === 0 && covers.length === 0) return;
    await Promise.all([Substitution.deleteMany(where), AttendanceCover.deleteMany({ tenantId: school, absentTeacherId: leave.teacherId, date: { $gte: leave.fromDate, $lte: leave.toDate } })]);
    const byTeacher = new Map<string, Set<string>>();
    for (const s of made) byTeacher.set(s.substituteTeacherId.toString(), (byTeacher.get(s.substituteTeacherId.toString()) ?? new Set()).add(s.date));
    for (const c of covers) byTeacher.set(c.coverTeacherId.toString(), (byTeacher.get(c.coverTeacherId.toString()) ?? new Set()).add(c.date));
    for (const [teacherId, days] of byTeacher) Notify.substituteReleased(tenantId, actorId, { teacherId, absentName: leave.personName, days: [...days].sort() });
  }

  /**
   * The school's list, of everyone or only teachers or staff: the unanswered ones (oldest day first; the late ones with the last one gone first) or all
   * (newest first); and how many are waiting in all, those whose days have passed left out.
   */
  static async list(tenantId: string, query: StaffLeaveQuery): Promise<{ items: StaffLeaveDto[]; waiting: number }> {
    const school = asId(tenantId);
    const today = indiaNow().date;
    const filter = {
      tenantId: school,
      ...(query.who === "all" ? {} : { kind: query.who }),
      ...(query.status === "all" ? {} : { status: "pending" }),
      ...(query.status === "new" ? { toDate: { $gte: today } } : query.status === "late" ? { toDate: { $lt: today } } : {}),
    };
    const [items, waiting] = await Promise.all([
      StaffLeave.find(filter)
        .sort(query.status === "all" ? { createdAt: -1 } : query.status === "late" ? { toDate: -1, createdAt: -1 } : { fromDate: 1, createdAt: 1 })
        .limit(300)
        .lean(),
      StaffLeave.countDocuments({ tenantId: school, status: "pending", toDate: { $gte: today } }),
    ]);
    const others = await StaffLeaveService.othersOn(school, items as IStaffLeave[]);
    return { items: items.map((l) => ({ ...toDto(l as IStaffLeave, today), ...(l.status === "pending" ? { others: others(l as IStaffLeave) } : {}) })), waiting };
  }

  /** Those of these leaves whose person has left the school since: they are neither away nor waiting for an answer. */
  static async leftOf(school: Types.ObjectId, leaves: Pick<IStaffLeave, "_id" | "teacherId" | "staffMemberId">[]): Promise<Set<string>> {
    if (leaves.length === 0) return new Set();
    const [teachers, staff] = await Promise.all([
      Teacher.find({ tenantId: school, _id: { $in: leaves.flatMap((l) => l.teacherId ?? []) }, isActive: false }).select("_id").lean(),
      StaffMember.find({ tenantId: school, _id: { $in: leaves.flatMap((l) => l.staffMemberId ?? []) }, status: "inactive" }).select("_id").lean(),
    ]);
    const gone = new Set([...teachers, ...staff].map((p) => p._id.toString()));
    return new Set(leaves.filter((l) => gone.has((l.teacherId ?? l.staffMemberId)?.toString() ?? "")).map((l) => l._id.toString()));
  }

  /**
   * Who else is away on the days of a leave that waits (2026-12-31, the owner: seen while approving): the other teachers for a teacher's, the other staff
   * for a staff member's; the approved ones first, then the ones still asked.
   */
  private static async othersOn(school: Types.ObjectId, leaves: IStaffLeave[]): Promise<(leave: IStaffLeave) => OtherLeave[]> {
    const waiting = leaves.filter((l) => l.status === "pending");
    if (waiting.length === 0) return () => [];
    const from = waiting.reduce((min, l) => (l.fromDate < min ? l.fromDate : min), waiting[0].fromDate);
    const to = waiting.reduce((max, l) => (l.toDate > max ? l.toDate : max), waiting[0].toDate);
    const kinds = [...new Set(waiting.map((l) => l.kind))];
    const found = await StaffLeave.find({ tenantId: school, kind: { $in: kinds }, status: { $in: ["approved", "pending"] }, fromDate: { $lte: to }, toDate: { $gte: from } })
      .select("kind teacherId staffMemberId userId personName fromDate toDate status")
      .sort({ status: 1, fromDate: 1, personName: 1 })
      .lean();
    const left = await StaffLeaveService.leftOf(school, found as IStaffLeave[]);
    return (leave) =>
      found
        .filter((o) => !left.has(o._id.toString()))
        .filter((o) => o.kind === leave.kind && !o.userId.equals(leave.userId) && o.fromDate <= leave.toDate && o.toDate >= leave.fromDate)
        .map((o) => ({ id: o._id.toString(), name: o.personName, fromDate: o.fromDate, toDate: o.toDate, status: o.status as OtherLeave["status"] }));
  }

  /** How many applications of the teachers and of the staff are not answered yet. */
  static async waiting(tenantId: string): Promise<{ teachers: LeaveCounts; staff: LeaveCounts }> {
    const today = indiaNow().date;
    const count = (kind: StaffLeaveKind, days: object) => StaffLeave.countDocuments({ tenantId: asId(tenantId), kind, status: "pending", toDate: days });
    const [teachersNew, teachersLate, staffNew, staffLate] = await Promise.all([
      count("teacher", { $gte: today }),
      count("teacher", { $lt: today }),
      count("staff", { $gte: today }),
      count("staff", { $lt: today }),
    ]);
    return { teachers: { new: teachersNew, late: teachersLate }, staff: { new: staffNew, late: staffLate } };
  }

  static async exists(tenantId: string, id: string): Promise<boolean> {
    return (await StaffLeave.countDocuments({ _id: asId(id), tenantId: asId(tenantId) })) > 0;
  }

  /** The school answers a waiting application, one whose days are over too. Not one's own. The person hears it. */
  static async decide(tenantId: string, actor: { userId: string; role: string }, id: string, input: DecideStaffLeaveInput): Promise<StaffLeaveDto> {
    const leave = await StaffLeave.findOne({ _id: asId(id), tenantId: asId(tenantId) }).lean();
    if (!leave) throw NOT_FOUND();
    if (leave.userId.toString() === actor.userId) throw ApiError.forbidden("You cannot answer your own leave: another admin does.", "OWN_LEAVE");
    const today = indiaNow().date;
    if (leave.status !== "pending") throw ApiError.conflict(`This leave is already ${leave.status}.`, "LEAVE_ANSWERED");
    const by = await User.findById(actor.userId).select("name role").lean();
    const decidedBy = { name: by?.name ?? "The school", role: by?.role ?? actor.role };
    const after = await StaffLeave.findOneAndUpdate(
      { _id: leave._id, tenantId: asId(tenantId), status: "pending" },
      { $set: { status: input.status, note: input.note, decidedBy, decidedAt: new Date() } },
      { new: true }
    ).lean();
    // Answered by someone else a moment ago.
    if (!after) throw ApiError.conflict("This leave was just answered: look at it again.", "LEAVE_ANSWERED");
    Notify.staffLeaveDecided(tenantId, actor.userId, { userId: leave.userId.toString(), status: input.status, when: whenWords(leave), decider: decidedBy.name, note: input.note });
    // Their classes are told who will not come: nothing to tell of days that are over.
    const ahead = leave.toDate >= today;
    for (const copy of await StaffLeaveService.copiesOf(tenantId, after as IStaffLeave)) {
      await StaffLeave.updateOne({ _id: copy._id, tenantId: copy.tenantId, status: "pending" }, { $set: { status: input.status, note: input.note, decidedBy, decidedAt: after.decidedAt } });
      if (copy.teacherId && ahead) {
        const title = input.status === "approved" ? `${copy.personName} will be on leave` : `Leave not approved: ${copy.personName}`;
        Notify.teacherAway(copy.tenantId.toString(), actor.userId, { teacherId: copy.teacherId.toString(), title, when: whenWords(copy) });
      }
    }
    if (leave.teacherId && ahead) {
      const title = input.status === "approved" ? `${leave.personName} will be on leave` : `Leave not approved: ${leave.personName}`;
      Notify.teacherAway(tenantId, actor.userId, { teacherId: leave.teacherId.toString(), title, when: whenWords(leave) });
    }
    return toDto(after as IStaffLeave, today);
  }

  /** The days of the range each person is on an approved leave: person id -> the days. The attendance sheets read it (Leave, not Absent). */
  static async leaveDays(tenantId: string, kind: StaffLeaveKind, personIds: (string | Types.ObjectId)[], from: string, to: string): Promise<Map<string, Set<string>>> {
    const found = new Map<string, Set<string>>();
    if (personIds.length === 0 || from > to) return found;
    const field = kind === "teacher" ? "teacherId" : "staffMemberId";
    const leaves = await StaffLeave.find({ tenantId: asId(tenantId), kind, [field]: { $in: personIds.map(asId) }, status: "approved", fromDate: { $lte: to }, toDate: { $gte: from } })
      .select(`${field} fromDate toDate`)
      .lean();
    for (const l of leaves) {
      const id = (kind === "teacher" ? l.teacherId : l.staffMemberId)!.toString();
      const days = found.get(id) ?? new Set<string>();
      for (const day of eachDay(l.fromDate > from ? l.fromDate : from, l.toDate < to ? l.toDate : to)) days.add(day);
      found.set(id, days);
    }
    return found;
  }

  /** The teachers (or staff) on an approved leave on this day, each with the last day of that leave ("2026-11-26"). */
  static async endsOn(tenantId: string, kind: StaffLeaveKind, day: string): Promise<Map<string, string>> {
    const leaves = await StaffLeave.find({ tenantId: asId(tenantId), kind, status: "approved", fromDate: { $lte: day }, toDate: { $gte: day } })
      .select("teacherId staffMemberId toDate")
      .lean();
    return new Map(leaves.map((l) => [(kind === "teacher" ? l.teacherId : l.staffMemberId)!.toString(), l.toDate]));
  }

  /** The teachers (or staff) on an approved leave on this day. */
  static async onLeaveOn(tenantId: string, kind: StaffLeaveKind, day: string): Promise<Set<string>> {
    const leaves = await StaffLeave.find({ tenantId: asId(tenantId), kind, status: "approved", fromDate: { $lte: day }, toDate: { $gte: day } })
      .select("teacherId staffMemberId")
      .lean();
    return new Set(leaves.map((l) => (kind === "teacher" ? l.teacherId : l.staffMemberId)!.toString()));
  }
}
