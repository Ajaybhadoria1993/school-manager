import { ApiError } from "../../../utils/ApiError";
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

/** The write of leaving: the last scan of the day is when they left. */
export const leftUpdate = (at: Date, by: { name: string; role: string }) => ({
  $set: { checkedOutAt: at },
  $push: { log: { at, action: "checked_out" as const, status: "present" as const, by, note: null } },
});
