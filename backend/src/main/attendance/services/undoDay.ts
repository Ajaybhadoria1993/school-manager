import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { reportError } from "../../../utils/logger";
import { User } from "../../users/models/User";
import { StaffAttendance } from "../models/StaffAttendance";
import type { StaffLeaveKind } from "../models/StaffLeave";
import { TeacherAttendance, type DaySnapshot, type SchoolMark } from "../models/TeacherAttendance";
import { mirrorDay, siblingsOf } from "./sharedPerson";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const fromDay = (day: string) => new Date(`${day}T00:00:00.000Z`);

/** What the log says the day went back to. */
const statusOf = (s: DaySnapshot): SchoolMark => (s.mark === "absent" || s.mark === "leave" ? s.mark : s.halfDay ? "half_day" : "present");

/**
 * Undo of the school's last mark of a day (2026-12-26, the owner: "galti s kisi ko click kr diya to undo ... reception n lga di aur admin n
 * kuch aur lga di, undo s wapas ho jaye"): the day goes back to how it was just before that mark (the earlier mark of the school, the person's
 * own scan, or nothing at all: then the day is off the books again). Each Undo goes one mark further back. A day the school never marked has
 * nothing to undo (409 NOTHING_TO_UNDO); a day changed meanwhile by someone else is refused (409 DAY_CHANGED) so nothing is lost. The person's
 * other sides of the school get the same day. Answers the record as it is now, or null when the day has no mark any more.
 */
export async function undoSchoolMark(kind: StaffLeaveKind, tenantId: string, personId: Types.ObjectId, date: string, actor: { userId: string; role: string }) {
  const field = kind === "teacher" ? "teacherId" : "staffMemberId";
  const where = { tenantId: asId(tenantId), [field]: personId, date: fromDay(date) };
  const record = kind === "teacher" ? await TeacherAttendance.findOne(where).lean() : await StaffAttendance.findOne(where).lean();
  const last = record?.undo?.at(-1);
  if (!record || !last) throw ApiError.conflict("There is no mark of the school to undo on this day.", "NOTHING_TO_UNDO");
  // Only if the day is still as it was read (two people pressing Undo at once undo one mark, not two).
  const same = { tenantId: asId(tenantId), _id: record._id, updatedAt: record.updatedAt };
  const changed = () => ApiError.conflict("This day was changed just now. Look at it again and undo if you still want to.", "DAY_CHANGED");

  if (last.none) {
    const gone = kind === "teacher" ? await TeacherAttendance.deleteOne(same) : await StaffAttendance.deleteOne(same);
    if (gone.deletedCount === 0) throw changed();
    await dropCopies(kind, tenantId, personId, fromDay(date));
    return null;
  }

  const now = indiaNow();
  const user = await User.findById(actor.userId).select("name").lean();
  const by = { name: user?.name ?? "The school", role: actor.role };
  const update = {
    $set: {
      mark: last.mark ?? "present",
      halfDay: last.halfDay,
      checkedInAt: last.checkedInAt,
      checkedOutAt: last.checkedOutAt,
      lateByMinutes: last.lateByMinutes,
      source: last.source ?? "school",
      note: last.note,
      leftReason: last.leftReason,
    },
    $push: { log: { at: now.at, action: "marked_by_school" as const, status: statusOf(last), by, note: "Undo" } },
    $pop: { undo: 1 as const },
  };
  const saved =
    kind === "teacher"
      ? await TeacherAttendance.findOneAndUpdate(same, update, { new: true }).lean()
      : await StaffAttendance.findOneAndUpdate(same, update, { new: true }).lean();
  if (!saved) throw changed();
  await mirrorDay(kind, tenantId, personId, fromDay(date));
  return saved;
}

/** The day was taken off the books: its copies on the person's other sides go too (only a mark the school made there). */
async function dropCopies(kind: StaffLeaveKind, tenantId: string, personId: Types.ObjectId, date: Date): Promise<void> {
  try {
    const field = kind === "teacher" ? "teacherId" : "staffMemberId";
    for (const sibling of await siblingsOf(kind, tenantId, personId)) {
      const filter = { tenantId: asId(sibling.tenantId), [field]: sibling.personId, date, source: "school" };
      if (kind === "teacher") await TeacherAttendance.deleteOne(filter);
      else await StaffAttendance.deleteOne(filter);
    }
  } catch (error) {
    reportError(error, { step: "take a school mark back on every side", tenantId });
  }
}
