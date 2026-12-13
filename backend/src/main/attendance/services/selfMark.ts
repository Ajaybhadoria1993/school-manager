import { ApiError } from "../../../utils/ApiError";
import type { AttendanceMethod } from "../models/AttendanceQr";

/**
 * Marking oneself present without mistakes (2026-12-08, docs/attendance.md > "Mistakes"). The school chooses one way to mark (the button or
 * its QR) and the other is refused; a present mark the person made themselves can be taken back, with a reason, for 30 minutes.
 */

/** How long a person's own present mark can be taken back. */
export const UNDO_MINUTES = 30;
const UNDO_MS = UNDO_MINUTES * 60 * 1000;

export interface AttendanceRule {
  method: AttendanceMethod;
  /** With the QR: a later scan of the day is leaving. */
  scanOut: boolean;
}
export const USUAL_RULE: AttendanceRule = { method: "button", scanOut: true };

type OwnMark = { mark: string; source: string; checkedInAt: Date | null; checkedOutAt: Date | null };

/** Until when this day's mark can still be taken back (an ISO time), or null when it cannot (any more). */
export function undoUntil(record: OwnMark | null | undefined, now: Date): string | null {
  if (!record || record.source !== "self" || record.mark !== "present" || !record.checkedInAt || record.checkedOutAt) return null;
  const until = record.checkedInAt.getTime() + UNDO_MS;
  return now.getTime() <= until ? new Date(until).toISOString() : null;
}

/** Refuses taking back a mark that is not the person's own, is over 30 minutes old, or was followed by a scan out. */
export function mayUndo(record: OwnMark | null | undefined, now: Date): asserts record is OwnMark {
  if (!record) throw ApiError.conflict("You have not marked today.", "NOTHING_TO_UNDO");
  if (record.source !== "self" || record.mark !== "present" || !record.checkedInAt) {
    throw ApiError.conflict("The school marked this day. Ask the school to change it.", "MARKED_BY_SCHOOL");
  }
  if (record.checkedOutAt) throw ApiError.conflict("You have already scanned out today. Ask the school to change the day.", "ALREADY_LEFT");
  if (now.getTime() > record.checkedInAt.getTime() + UNDO_MS) {
    throw ApiError.conflict(`A present mark can be taken back only within ${UNDO_MINUTES} minutes of making it.`, "UNDO_TIME_OVER");
  }
}

/** The school marks one way: the button is refused when it uses the QR, and the QR when it uses the button. */
export function onlyThisWay(rule: AttendanceRule, via: AttendanceMethod): void {
  if (via === "button" && rule.method === "qr") throw ApiError.conflict("Your school marks attendance by scanning its QR code. Scan it in the app.", "USE_QR");
  if (via === "qr" && rule.method === "button") throw ApiError.conflict("Your school marks attendance with the I am present button, not the QR code.", "QR_NOT_IN_USE");
}

export const ON_LEAVE_MESSAGE = "You are on leave today. Tick that you came to school to mark yourself present.";
