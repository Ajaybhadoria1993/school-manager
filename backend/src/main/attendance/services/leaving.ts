import { ApiError } from "../../../utils/ApiError";
import { clock12 } from "../../timetable/time";
import type { ITeacherAttendance } from "../models/TeacherAttendance";

/** What a scan of the school's QR did: they came, they left, or they had only just come (the camera reading it twice). */
export type ScanAction = "in" | "out" | "already_in";
export interface ScanMark {
  action: ScanAction;
  date: string;
  /** "08:10", Indian time: when they came (`in`, `already_in`) or left (`out`). */
  time: string;
  lateByMinutes: number;
  name: string;
}

/** A second scan this soon after coming is not leaving. */
const JUST_CAME_MS = 5 * 60 * 1000;

/**
 * A scan on a day that already has its mark: leaving, unless they have only just come, or the school does not ask for a scan on the way out
 * (`scanOut` off, 2026-12-08). A day the school put as Absent or Leave stays so.
 */
export function secondScan(record: Pick<ITeacherAttendance, "mark" | "checkedInAt" | "checkedOutAt">, now: Date, scanOut = true): Exclude<ScanAction, "in"> {
  if (record.mark !== "present") {
    throw ApiError.conflict(`The school has marked you ${record.mark === "leave" ? "on leave" : "absent"} today. Ask the school to change it.`, "ALREADY_MARKED");
  }
  if (!scanOut) return "already_in";
  if (!record.checkedOutAt && record.checkedInAt && now.getTime() - record.checkedInAt.getTime() < JUST_CAME_MS) return "already_in";
  return "out";
}

/** What someone leaving before school ends says: half day or not, and why. */
export interface LeftEarly {
  halfDay: boolean;
  reason: string;
}

/** The write of leaving: the last scan of the day is when they left. `early`: they left before school ended, and said why. */
export const leftUpdate = (at: Date, by: { name: string; role: string }, early?: LeftEarly) => {
  const half = !!early?.halfDay;
  const reason = early?.reason || null;
  return {
    $set: { checkedOutAt: at, ...(early ? { leftReason: reason } : {}), ...(half ? { halfDay: true } : {}) },
    $push: { log: { at, action: "checked_out" as const, status: half ? ("half_day" as const) : ("present" as const), by, note: reason } },
  };
};

/** The write of a half day said from their own login: they are logged out now, unless a scan already did. */
export const halfDayUpdate = (record: Pick<ITeacherAttendance, "checkedOutAt">, at: Date, by: { name: string; role: string }, reason: string) => ({
  $set: { halfDay: true, leftReason: reason, checkedOutAt: record.checkedOutAt ?? at },
  $push: { log: { at, action: "checked_out" as const, status: "half_day" as const, by, note: reason } },
});

/** Refuses a half day for someone who has not come, already has one, or after school has ended (`end`, minutes after midnight). */
export function mayTakeHalfDay<R extends Pick<ITeacherAttendance, "mark" | "halfDay">>(record: R | null | undefined, end: number | null, nowMinutes: number): asserts record is R {
  if (!record) throw ApiError.conflict("Mark yourself present first. A half day is taken after you have come.", "NOT_MARKED_PRESENT");
  if (record.mark !== "present") {
    throw ApiError.conflict(`The school has marked you ${record.mark === "leave" ? "on leave" : "absent"} today. Ask the school to change it.`, "ALREADY_MARKED");
  }
  if (record.halfDay) throw ApiError.conflict("Today is already a half day.", "ALREADY_HALF_DAY");
  if (end !== null && nowMinutes >= end) throw ApiError.conflict("School time is over for today.", "SCHOOL_TIME_OVER");
}

/**
 * A scan on the way out before school ends asks why, once: not when they have already left or taken the half day. Throws the question
 * (`EARLY_REASON_NEEDED`) when nothing is said yet; answers what was said when it is early, else nothing.
 */
export function earlyLeaving(record: Pick<ITeacherAttendance, "checkedOutAt" | "halfDay">, end: number | null, nowMinutes: number, said?: LeftEarly): LeftEarly | undefined {
  if (record.checkedOutAt || record.halfDay || end === null || nowMinutes >= end) return undefined;
  if (!said) throw ApiError.conflict(`School ends at ${clock12(end)}. Say why you are leaving early.`, "EARLY_REASON_NEEDED");
  return said;
}
