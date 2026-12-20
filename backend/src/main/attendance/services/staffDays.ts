import { Types } from "mongoose";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { StaffAttendance } from "../models/StaffAttendance";
import { TeacherAttendance, type ITeacherAttendance } from "../models/TeacherAttendance";
import { StaffLeaveService } from "./staffLeave.service";
import type { DayRecord, TeacherLike } from "./teacher.service";

/**
 * One person, one attendance (2026-12-20, the owner: "staff bhi hoon aur teacher bhi: scan kiya to dono jagah lage"). One of the Staff list
 * who teaches marks on the teachers' books, and the staff's sheet and the salary read the same days. Days marked on the staff's books (before
 * they began to teach, or after they stopped) stay theirs.
 */

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const fromDay = (day: string) => new Date(`${day}T00:00:00.000Z`);

export interface StaffOnBooks {
  _id: Types.ObjectId;
  userId?: Types.ObjectId | null;
  teacherId?: Types.ObjectId | null;
  formerTeacherId?: Types.ObjectId | null;
  joiningDate?: Date | null;
  createdAt: Date;
}

/** Each person's days, everything keyed by the STAFF record's id (`records`: "<id>:<day>"), ready for `rowFor` / `dayStatus`. */
export async function staffDaysOf(tenantId: string, staff: StaffOnBooks[], from: string, to: string) {
  const school = asId(tenantId);
  const range = { $gte: fromDay(from), $lte: fromDay(to) };
  const ids = staff.map((s) => s._id);
  const taughtAs = new Map(staff.flatMap((s) => {
    const teacherId = s.teacherId ?? s.formerTeacherId;
    return teacherId ? [[teacherId.toString(), s] as const] : [];
  }));
  const teacherIds = [...taughtAs.keys()].map(asId);
  const [own, taught, ownLeaves, taughtLeaves, teachers] = await Promise.all([
    StaffAttendance.find({ tenantId: school, staffMemberId: { $in: ids }, date: range }).lean(),
    teacherIds.length ? (TeacherAttendance.find({ tenantId: school, teacherId: { $in: teacherIds }, date: range }).lean() as Promise<ITeacherAttendance[]>) : Promise.resolve([]),
    StaffLeaveService.leaveDays(tenantId, "staff", ids, from, to),
    StaffLeaveService.leaveDays(tenantId, "teacher", teacherIds, from, to),
    teacherIds.length ? Teacher.find({ tenantId: school, _id: { $in: teacherIds } }).select("offDays userId").lean() : Promise.resolve([]),
  ]);

  const records = new Map<string, DayRecord>(own.map((r) => [`${r.staffMemberId.toString()}:${dayOf(r.date)}`, r as unknown as DayRecord]));
  for (const record of taught) {
    const member = taughtAs.get(record.teacherId.toString())!;
    const key = `${member._id.toString()}:${dayOf(record.date)}`;
    // Teaching now: the teachers' books are the ones they mark on. Stopped: the staff's are.
    if (member.teacherId || !records.has(key)) records.set(key, record as unknown as DayRecord);
  }

  const leaves = new Map(ownLeaves);
  for (const [teacherId, days] of taughtLeaves) {
    const id = taughtAs.get(teacherId)!._id.toString();
    leaves.set(id, new Set([...(leaves.get(id) ?? []), ...days]));
  }

  const teacherOf = new Map(teachers.map((t) => [t._id.toString(), t]));
  const people = new Map(
    staff.map((s) => {
      const teacher = s.teacherId ? teacherOf.get(s.teacherId.toString()) : undefined;
      const person: TeacherLike = { _id: s._id, userId: s.userId ?? teacher?.userId ?? null, createdAt: s.createdAt, joiningDate: s.joiningDate ?? null, offDays: teacher?.offDays ?? [] };
      return [s._id.toString(), person] as const;
    })
  );
  return { people, records, leaves };
}

/** A teacher record with no login of its own (a Principal who teaches keeps theirs): the login is the Staff list's. Teacher id -> login. */
export async function loginsFromStaff(tenantId: string, teacherIds: Types.ObjectId[]): Promise<Map<string, Types.ObjectId>> {
  if (!teacherIds.length) return new Map();
  const members = await StaffMember.find({ tenantId: asId(tenantId), teacherId: { $in: teacherIds }, userId: { $type: "objectId" } }).select("teacherId userId").lean();
  return new Map(members.map((m) => [m.teacherId!.toString(), m.userId!]));
}
