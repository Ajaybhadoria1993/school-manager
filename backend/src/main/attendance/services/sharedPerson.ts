import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { reportError } from "../../../utils/logger";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { sidesOfSchool } from "../../tenants/services/schoolSides";
import { StaffAttendance } from "../models/StaffAttendance";
import { StaffLeave, type StaffLeaveKind } from "../models/StaffLeave";
import { TeacherAttendance } from "../models/TeacherAttendance";

/**
 * Attendance and leave are the person's, not a side's (2026-12-05, asked for: "ek baar lage aur dono mein dikhe"). A person who works on two
 * sides of the school has a record on each (one login): what is marked, applied or answered on one side is written to the others too, so every
 * sheet, list and report keeps reading only its own side. Class teacher posts, subjects and timetables are NOT shared: they are each side's.
 */

/** The same person on another side: that side, and their record's id there. */
export interface Sibling {
  tenantId: string;
  personId: Types.ObjectId;
}

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

async function recordOn(kind: StaffLeaveKind, tenantId: Types.ObjectId, userId: Types.ObjectId) {
  return kind === "teacher"
    ? Teacher.findOne({ tenantId, userId, isActive: true }).select("_id").lean()
    : StaffMember.findOne({ tenantId, userId, status: "active", teacherId: null }).select("_id").lean();
}

export async function siblingsOf(kind: StaffLeaveKind, tenantId: string, personId: string | Types.ObjectId): Promise<Sibling[]> {
  const where = { _id: asId(personId), tenantId: asId(tenantId) };
  const person = kind === "teacher" ? await Teacher.findOne(where).select("userId").lean() : await StaffMember.findOne(where).select("userId").lean();
  const userId = person?.userId;
  if (!userId) return [];
  const others = (await sidesOfSchool(tenantId)).filter((side) => side.id.toString() !== tenantId);
  const found = await Promise.all(
    others.map(async (side) => {
      const record = await recordOn(kind, side.id, userId);
      return record ? [{ tenantId: side.id.toString(), personId: record._id }] : [];
    })
  );
  return found.flat();
}

const MARKED = ["mark", "source", "checkedInAt", "checkedOutAt", "lateByMinutes", "halfDay", "leftReason", "note", "log"] as const;

/** Writes one side's mark of a day to another side. A side with no running year has no attendance to write. */
async function copyDay(kind: StaffLeaveKind, from: Sibling, to: Sibling, date: Date): Promise<void> {
  const field = kind === "teacher" ? "teacherId" : "staffMemberId";
  const source = { tenantId: asId(from.tenantId), [field]: from.personId, date };
  const record = kind === "teacher" ? await TeacherAttendance.findOne(source).lean() : await StaffAttendance.findOne(source).lean();
  if (!record) return;
  const academicYearId = await AcademicYearService.activeYearId(to.tenantId);
  if (!academicYearId) return;
  const filter = { tenantId: asId(to.tenantId), [field]: to.personId, date };
  const update = { $set: { academicYearId, ...Object.fromEntries(MARKED.map((key) => [key, record[key] ?? null])) } };
  if (kind === "teacher") await TeacherAttendance.updateOne(filter, update, { upsert: true });
  else await StaffAttendance.updateOne(filter, update, { upsert: true });
}

/**
 * After a day was marked on one side: the same mark on the person's other sides. Answers those sides. The mark itself is made whatever happens
 * here: a failure is logged.
 */
export async function mirrorDay(kind: StaffLeaveKind, tenantId: string, personId: string | Types.ObjectId, date: Date): Promise<Sibling[]> {
  try {
    const siblings = await siblingsOf(kind, tenantId, personId);
    for (const sibling of siblings) await copyDay(kind, { tenantId, personId: asId(personId) }, sibling, date);
    return siblings;
  } catch (error) {
    reportError(error, { step: "keep a person's attendance the same on every side", tenantId });
    return [];
  }
}

/**
 * After a person took back their own present mark (2026-12-08): the copies on their other sides go too (only a mark they made; a side whose
 * school marked the day keeps it). A failure is logged.
 */
export async function unmirrorDay(kind: StaffLeaveKind, tenantId: string, personId: string | Types.ObjectId, date: Date): Promise<void> {
  try {
    const field = kind === "teacher" ? "teacherId" : "staffMemberId";
    for (const sibling of await siblingsOf(kind, tenantId, personId)) {
      const filter = { tenantId: asId(sibling.tenantId), [field]: sibling.personId, date, source: "self" };
      if (kind === "teacher") await TeacherAttendance.deleteOne(filter);
      else await StaffAttendance.deleteOne(filter);
    }
  } catch (error) {
    reportError(error, { step: "take a person's mark back on every side", tenantId });
  }
}

/** The person's other sides each get their own copy of a leave just applied (`sharedId` ties the copies together). */
export async function copyLeave(kind: StaffLeaveKind, from: Sibling, to: Sibling, leaveId: Types.ObjectId): Promise<void> {
  const leave = await StaffLeave.findOne({ _id: leaveId, tenantId: asId(from.tenantId) }).lean();
  if (!leave) return;
  const academicYearId = await AcademicYearService.activeYearId(to.tenantId);
  if (!academicYearId) return;
  const sharedId = leave.sharedId ?? leave._id;
  if (!leave.sharedId) await StaffLeave.updateOne({ _id: leave._id, tenantId: asId(from.tenantId) }, { $set: { sharedId } });
  if (await StaffLeave.exists({ tenantId: asId(to.tenantId), sharedId })) return;
  const { _id, tenantId: _tenant, createdAt: _made, updatedAt: _changed, ...details } = leave;
  await StaffLeave.create({
    ...details,
    tenantId: asId(to.tenantId),
    academicYearId,
    sharedId,
    teacherId: kind === "teacher" ? to.personId : null,
    staffMemberId: kind === "staff" ? to.personId : null,
  });
}

/** A person who has just been added to another side brings today's mark and the leave that is not over yet. */
export async function joinedSide(kind: StaffLeaveKind, from: Sibling, to: Sibling): Promise<void> {
  try {
    const today = indiaNow().date;
    await copyDay(kind, from, to, new Date(`${today}T00:00:00.000Z`));
    const field = kind === "teacher" ? "teacherId" : "staffMemberId";
    const open = await StaffLeave.find({ tenantId: asId(from.tenantId), kind, [field]: from.personId, status: { $in: ["pending", "approved"] }, toDate: { $gte: today } })
      .select("_id")
      .lean();
    for (const leave of open) await copyLeave(kind, from, to, leave._id);
  } catch (error) {
    reportError(error, { step: "bring a person's attendance and leave to their new side", tenantId: to.tenantId });
  }
}
