import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { reportError } from "../../../utils/logger";
import { isWhatsAppConfigured, sendWhatsAppTemplate } from "../../../utils/whatsapp";
import { StaffAttendanceService } from "../../attendance/services/staff.service";
import { TeacherAttendanceService } from "../../attendance/services/teacher.service";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { Tenant } from "../../tenants/models/Tenant";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { DEFAULT_REPORT_TIME, WHATSAPP_TEMPLATES } from "../constants";
import { sendNewest, withBanner } from "./newestTemplate";
import { longDay } from "./whatsappMessages";

/** A server that comes up late still sends the day's report, but not at night. */
const LAST_MINUTE = 22 * 60;
/** Names in one line of the message: the template's text and both lines must stay within Meta's 1024 characters. */
const MAX_NAMES = 12;
const MAX_LINE = 320;

export interface StaffDay {
  present: string[];
  absent: string[];
  leave: string[];
  notMarked: string[];
}

/** Which line of the report a day's status belongs to; a day that is not theirs (a day off, before they joined) belongs to none. */
const LINE_OF: Partial<Record<string, keyof StaffDay>> = { present: "present", late: "present", half_day: "present", absent: "absent", leave: "leave", pending: "notMarked", no_login: "notMarked" };

/** "Ravi Sharma, Sunita Rao and 3 more", or "None". */
function namesLine(names: string[]): string {
  const sorted = [...names].sort((a, b) => a.localeCompare(b));
  let shown = sorted.slice(0, MAX_NAMES);
  while (shown.length > 1 && shown.join(", ").length > MAX_LINE) shown = shown.slice(0, -1);
  const more = sorted.length - shown.length;
  return shown.length === 0 ? "None" : `${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

/**
 * The staff attendance report (docs/whatsapp.md): on each day the school runs, once, at the time the school chose, how many teachers and
 * staff came, to the number the school named. The server asks `runDue` every few minutes.
 */
export class StaffReportJob {
  /**
   * The day of every teacher and staff member of the school (all its mediums and branches), each person once. Null when the school is closed
   * that day (a Sunday or other day off, a holiday).
   */
  static async dayOf(tenantId: string, date: string): Promise<StaffDay | null> {
    const people = new Map<string, { name: string; line: keyof StaffDay }>();
    let open = false;
    for (const record of await recordsOfSchool(tenantId)) {
      const id = record.toString();
      const range = { from: date, to: date };
      const [teachers, staff] = await Promise.all([TeacherAttendanceService.sheet(id, range), StaffAttendanceService.sheet(id, range)]);
      const day = teachers.days[0];
      if (!day?.working || day.holiday) continue;
      open = true;
      // Someone who works on two sides is one person: they share a login.
      const [teacherLogins, staffLogins] = await Promise.all([
        Teacher.find({ tenantId: record, isActive: true, userId: { $type: "objectId" } }).select("userId").lean(),
        StaffMember.find({ tenantId: record, userId: { $type: "objectId" } }).select("userId teacherId").lean(),
      ]);
      const loginOf = new Map([...teacherLogins, ...staffLogins].map((p) => [p._id.toString(), p.userId!.toString()]));
      // One who teaches and is on the Staff list is on both sheets, and one person here.
      for (const member of staffLogins) if (member.teacherId) loginOf.set(member.teacherId.toString(), member.userId!.toString());
      for (const row of [...teachers.teachers, ...staff.staff]) {
        const line = LINE_OF[row.records[0]?.status ?? ""];
        if (line) people.set(loginOf.get(row.id) ?? row.id, { name: row.name, line });
      }
    }
    if (!open) return null;
    const result: StaffDay = { present: [], absent: [], leave: [], notMarked: [] };
    for (const { name, line } of people.values()) result[line].push(name);
    return result;
  }

  /** Every school whose report is due and not yet sent today. One school's failure does not stop the others. */
  static async runDue(): Promise<void> {
    if (!isWhatsAppConfigured()) return;
    const { date, minutes } = indiaNow();
    if (minutes >= LAST_MINUTE) return;
    const schools = await Tenant.find({
      parentTenantId: null,
      approvalStatus: "approved",
      isActive: true,
      "whatsapp.allowed": true,
      "whatsapp.enabled": { $ne: false },
      // Switched off by the super admin, or by the school's plan (Basic without the add-on).
      disabledFeatures: { $ne: "whatsapp" },
      planDisabledFeatures: { $ne: "whatsapp" },
      "whatsapp.staffReport.mobile": { $type: "string" },
    })
      .select("name whatsapp.staffReport")
      .lean();
    for (const school of schools) {
      const report = school.whatsapp!.staffReport!;
      if (minutes < (report.time ?? DEFAULT_REPORT_TIME) || report.lastSentOn === date) continue;
      const tenantId = school._id.toString();
      try {
        // Today is taken before anything is sent, so two runs (or two servers) never send it twice.
        if (await StaffReportJob.claim(school._id, date)) await StaffReportJob.send(tenantId, school.name, report.mobile!, date);
      } catch (err) {
        reportError(err, { source: "staffReport", tenantId });
      }
    }
  }

  private static async claim(tenantId: Types.ObjectId, date: string): Promise<boolean> {
    const done = await Tenant.updateOne({ _id: tenantId, "whatsapp.staffReport.lastSentOn": { $ne: date } }, { $set: { "whatsapp.staffReport.lastSentOn": date } });
    return done.modifiedCount > 0;
  }

  /** One school's report of one day; nothing on a day it is closed, or for a school with no staff yet. */
  private static async send(tenantId: string, school: string, mobile: string, date: string): Promise<void> {
    const day = await StaffReportJob.dayOf(tenantId, date);
    if (!day) return;
    const { present, absent, leave, notMarked } = day;
    if (present.length + absent.length + leave.length + notMarked.length === 0) return;
    const values = [
      school,
      longDay(date),
      String(present.length),
      String(absent.length),
      String(leave.length),
      String(notMarked.length),
      namesLine(absent),
      namesLine(notMarked),
    ];
    await sendNewest(tenantId, [
      withBanner(tenantId, "attendance", WHATSAPP_TEMPLATES.staffAttendanceBanner, mobile, values),
      { template: WHATSAPP_TEMPLATES.staffAttendance, send: () => sendWhatsAppTemplate(mobile, WHATSAPP_TEMPLATES.staffAttendance, values) },
    ]);
  }
}

/** Looks every few minutes for schools whose report is due. Returns how to stop. */
export function startStaffReports(everyMs = 5 * 60_000): () => void {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    StaffReportJob.runDue()
      .catch((err) => reportError(err, { source: "staffReport" }))
      .finally(() => (running = false));
  };
  const timer = setInterval(tick, everyMs);
  timer.unref();
  tick();
  return () => clearInterval(timer);
}
