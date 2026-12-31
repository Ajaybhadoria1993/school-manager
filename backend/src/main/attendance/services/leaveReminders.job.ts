import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { reportError } from "../../../utils/logger";
import { LeaveRequest } from "../../classroom/models/LeaveRequest";
import { fromDay, toDay } from "../../classroom/services/calendar.service";
import { plusDays } from "../../classroom/services/handOver";
import { isFeatureOff } from "../../features/services/featureAccess.service";
import { dayRange, Notify } from "../../notifications/services/events";
import { Student } from "../../students/models/Student";
import { fullName } from "../../students/services/shared";
import { Tenant } from "../../tenants/models/Tenant";
import { StaffLeave, type StaffLeaveKind } from "../models/StaffLeave";
import { StaffLeaveService } from "./staffLeave.service";

/** Between 9 in the morning and 8 in the evening in India: nobody's phone rings at night. */
const FIRST_MINUTE = 9 * 60;
const LAST_MINUTE = 20 * 60;
/** One sent a moment ago has just rung the bell itself: it is not asked about again before this. */
const WAITS_FIRST_MS = 2 * 60 * 60_000;

/**
 * The leave nobody answered (2026-12-31, the owner: a reminder a day before): from the morning before its first day, whoever answers it is reminded,
 * once for each leave. One sent too late for that is reminded of on the day itself. The leaves found together make one line of the bell for each
 * kind of person (docs/attendance.md > Leave). The server asks `runDue` every few minutes.
 */
export class LeaveReminderJob {
  /** Every running school that uses Leave. One school's failure does not stop the others. */
  static async runDue(): Promise<void> {
    const { date, minutes, at } = indiaNow();
    if (minutes < FIRST_MINUTE || minutes >= LAST_MINUTE) return;
    const schools = await Tenant.find({ approvalStatus: "approved", isActive: true }).select("_id parentTenantId").lean();
    const open = new Set(schools.map((s) => s._id.toString()));
    const sentBefore = new Date(at.getTime() - WAITS_FIRST_MS);
    for (const school of schools) {
      // A medium of a school that is switched off is off too.
      if (school.parentTenantId && !open.has(school.parentTenantId.toString())) continue;
      try {
        if (await isFeatureOff(school._id, "leave")) continue;
        for (const day of [plusDays(date, 1), date]) {
          const when = day === date ? "today" : "tomorrow";
          await LeaveReminderJob.people(school._id, day, when, sentBefore, at);
          await LeaveReminderJob.children(school._id, day, when, sentBefore, at);
        }
      } catch (err) {
        reportError(err, { source: "leaveReminders", tenantId: school._id.toString() });
      }
    }
  }

  private static async people(tenantId: Types.ObjectId, day: string, when: "today" | "tomorrow", sentBefore: Date, at: Date): Promise<void> {
    const waiting = await StaffLeave.find({ tenantId, status: "pending", fromDate: day, remindedAt: null, createdAt: { $lte: sentBefore } })
      .sort({ createdAt: 1 })
      .lean();
    const left = await StaffLeaveService.leftOf(tenantId, waiting);
    const mine: typeof waiting = [];
    for (const leave of waiting) {
      if (left.has(leave._id.toString())) continue;
      // A person of two sides has a copy on each: only the side they applied on is reminded, as it was told of the application.
      if (leave.sharedId && !leave.sharedId.equals(leave._id)) continue;
      // Taken one by one, so an answer given meanwhile, or another server, never makes a second reminder.
      const taken = await StaffLeave.updateOne({ _id: leave._id, tenantId, status: "pending", remindedAt: null }, { $set: { remindedAt: at } });
      if (taken.modifiedCount > 0) mine.push(leave);
    }
    for (const kind of ["teacher", "staff"] satisfies StaffLeaveKind[]) {
      Notify.staffLeavesWaiting(
        tenantId.toString(),
        kind,
        when,
        mine.filter((l) => l.kind === kind).map((l) => ({ userId: l.userId.toString(), name: l.personName, line: [l.roleLabel, dayRange(l.fromDate, l.toDate), l.reason] }))
      );
    }
  }

  private static async children(tenantId: Types.ObjectId, day: string, when: "today" | "tomorrow", sentBefore: Date, at: Date): Promise<void> {
    const waiting = await LeaveRequest.find({ tenantId, status: "pending", fromDate: fromDay(day), remindedAt: null, createdAt: { $lte: sentBefore } })
      .sort({ createdAt: 1 })
      .lean();
    const mine: typeof waiting = [];
    for (const leave of waiting) {
      const taken = await LeaveRequest.updateOne({ _id: leave._id, tenantId, status: "pending", remindedAt: null }, { $set: { remindedAt: at } });
      if (taken.modifiedCount > 0) mine.push(leave);
    }
    if (mine.length === 0) return;
    const students = await Student.find({ tenantId, _id: { $in: mine.map((l) => l.studentId) } })
      .select("firstName lastName")
      .lean();
    const nameOf = new Map(students.map((s) => [s._id.toString(), fullName(s)]));
    Notify.leavesWaiting(
      tenantId.toString(),
      when,
      mine.map((l) => ({
        name: nameOf.get(l.studentId.toString()) ?? "A student",
        line: [l.label, dayRange(toDay(l.fromDate), toDay(l.toDate)), l.reason],
        unit: l.classId ? { classId: l.classId.toString(), sectionId: l.sectionId?.toString() ?? null } : null,
      }))
    );
  }
}

/** Looks every few minutes for leaves nobody answered. Returns how to stop. */
export function startLeaveReminders(everyMs = 10 * 60_000): () => void {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    LeaveReminderJob.runDue()
      .catch((err) => reportError(err, { source: "leaveReminders" }))
      .finally(() => (running = false));
  };
  const timer = setInterval(tick, everyMs);
  timer.unref();
  tick();
  return () => clearInterval(timer);
}
