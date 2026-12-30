import { Types } from "mongoose";
import { dayBook } from "../../accounts/services/reports.service";
import { schoolDays } from "../../attendance/services/schoolDays";
import { StaffAttendanceService } from "../../attendance/services/staff.service";
import { StudentDayService } from "../../attendance/services/studentDay.service";
import { TeacherAttendanceService } from "../../attendance/services/teacher.service";
import { Inquiry } from "../../inquiries/models/Inquiry";
import { Guardian } from "../../students/models/Guardian";
import { Student } from "../../students/models/Student";
import { RECEPTION_LINES } from "../constants";
import { SchoolDashboardService, type SchoolDashboardDto } from "./schoolDashboard.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const clock = (minutes: number | null) => (minutes === null ? null : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
/** An inquiry still being followed. */
const OPEN_INQUIRY = ["new", "follow_up", "visited"];

/** Which parts the caller may see: each is the permission of the page it comes from (RECEPTION_KEYS). */
export interface ReceptionAccess {
  students: boolean;
  teachers: boolean;
  staff: boolean;
  inquiries: boolean;
  fees: boolean;
  calendar: boolean;
}

/** Where a teacher or a staff member is today. "not_in": a working day of theirs with no mark yet (or no login to mark it with). */
export type PersonToday = "present" | "late" | "half_day" | "absent" | "leave" | "not_in";

export interface PeopleTodayDto {
  /** Everyone who works today (a day off, or a person added after school, is in no count). */
  total: number;
  counts: Record<PersonToday, number>;
  /** Everyone of `total`, by name: their place today, when they came, and by how many minutes late. */
  people: { id: string; name: string; post: string | null; status: PersonToday; time: string | null; lateBy: number | null }[];
}

export interface ReceptionDashboardDto {
  date: string;
  day: { working: boolean; holiday: string | null; start: string | null; end: string | null };
  /** The children of the day: only the classes that took attendance are counted; the ones not taken are named. */
  students: {
    total: number;
    classes: number;
    taken: number;
    counts: { present: number; late: number; absent: number; leave: number };
    notTaken: string[];
    /** The absent children (first RECEPTION_LINES), each with the parent to call. */
    absent: { id: string; name: string; admissionNumber: string; className: string; reason: string | null; parent: { name: string; relation: string; mobile: string | null } | null }[];
  } | null;
  teachers: PeopleTodayDto | null;
  staff: PeopleTodayDto | null;
  /** Families asked today, and the follow-up calls due today or missed (first RECEPTION_LINES, oldest day first). */
  inquiries: {
    today: number;
    followUpsDue: number;
    followUps: { id: string; number: string; parentName: string; childName: string; className: string | null; mobile: string; nextFollowUp: string }[];
  } | null;
  /** The fees taken today, as on the Day book. */
  fees: { collected: number; receipts: number } | null;
  upcoming: SchoolDashboardDto["upcoming"] | null;
}

type SheetRow = { id: string; name: string; designation?: string | null; department?: { label: string }; records: { status: string; checkedInTime: string | null; lateByMinutes: number | null }[] };

/** One sheet row of one day, as the desk reads it; null for a person who does not work that day. */
function personOf(row: SheetRow): PeopleTodayDto["people"][number] | null {
  const r = row.records[0];
  if (!r) return null;
  const status: PersonToday | null =
    r.status === "present" || r.status === "late" || r.status === "half_day" || r.status === "absent" || r.status === "leave" ? r.status : r.status === "pending" || r.status === "no_login" ? "not_in" : null;
  if (!status) return null;
  return { id: row.id, name: row.name, post: row.department?.label ?? row.designation ?? null, status, time: r.checkedInTime, lateBy: status === "late" ? r.lateByMinutes : null };
}

function peopleOf(rows: SheetRow[]): PeopleTodayDto {
  const people = rows.map(personOf).filter((p) => p !== null);
  const counts: Record<PersonToday, number> = { present: 0, late: 0, half_day: 0, absent: 0, leave: 0, not_in: 0 };
  for (const p of people) counts[p.status] += 1;
  return { total: people.length, counts, people };
}

/**
 * The receptionist's home (2026-12-07, owner: "reception ke dashboard me batao kaun se bachche aaye, teacher staff sab ka dikhe, aur reception
 * ki jo important cheezein hain wo dikhao"): one day (today), everything the front desk is asked about. Each part is the same as its own page
 * (Attendance > Student day, Teacher and Staff sheets, Inquiries, the Day book) and is null for a person who may not open that page.
 */
export class ReceptionDashboardService {
  static async today(tenantId: string, may: ReceptionAccess, date: string): Promise<ReceptionDashboardDto> {
    const [[school], students, teachers, staff, inquiries, fees, upcoming] = await Promise.all([
      schoolDays(tenantId, date, date),
      may.students ? ReceptionDashboardService.students(tenantId, date) : null,
      may.teachers ? TeacherAttendanceService.sheet(tenantId, { from: date, to: date }) : null,
      may.staff ? StaffAttendanceService.sheet(tenantId, { from: date, to: date } as Parameters<typeof StaffAttendanceService.sheet>[1]) : null,
      may.inquiries ? ReceptionDashboardService.inquiries(tenantId, date) : null,
      may.fees ? dayBook(tenantId, date, date) : null,
      may.calendar ? SchoolDashboardService.upcoming(tenantId, date) : null,
    ]);
    const open = !!school && school.working && !school.holiday;
    return {
      date,
      day: { working: open, holiday: school?.holiday ?? null, start: open ? clock(school.start) : null, end: open ? clock(school.end) : null },
      students,
      teachers: teachers ? peopleOf(teachers.teachers as SheetRow[]) : null,
      staff: staff ? peopleOf(staff.staff as SheetRow[]) : null,
      inquiries,
      fees: fees ? { collected: fees.totals.fees, receipts: fees.entries.filter((e) => e.type === "fee").length } : null,
      upcoming,
    };
  }

  private static async students(tenantId: string, date: string): Promise<NonNullable<ReceptionDashboardDto["students"]>> {
    const day = await StudentDayService.day(tenantId, { date } as Parameters<typeof StudentDayService.day>[1], { seesLeave: false });
    const absent = day.groups.filter((g) => g.saved).flatMap((g) => g.students.filter((s) => s.status === "absent" && !s.unmarked).map((s) => ({ ...s, className: g.label })));
    const shown = absent.slice(0, RECEPTION_LINES);
    // The parent to call: the child's primary guardian (else the first one).
    const kids = await Student.find({ tenantId: asId(tenantId), _id: { $in: shown.map((s) => asId(s.id)) } }).select("guardians").lean();
    const linkOf = new Map(kids.map((k) => [k._id.toString(), k.guardians.find((g) => g.isPrimary) ?? k.guardians[0] ?? null]));
    const guardianIds = [...linkOf.values()].flatMap((l) => (l ? [l.guardianId] : []));
    const guardians = guardianIds.length ? await Guardian.find({ tenantId: asId(tenantId), _id: { $in: guardianIds } }).select("name mobile").lean() : [];
    const guardianOf = new Map(guardians.map((g) => [g._id.toString(), g]));
    return {
      total: day.summary.students,
      classes: day.summary.classes,
      taken: day.summary.taken,
      counts: day.summary.counts,
      notTaken: day.groups.filter((g) => !g.saved && g.total > 0).map((g) => g.label),
      absent: shown.map((s) => {
        const link = linkOf.get(s.id) ?? null;
        const g = link ? guardianOf.get(link.guardianId.toString()) : undefined;
        return { id: s.id, name: s.name, admissionNumber: s.admissionNumber, className: s.className, reason: s.reason, parent: link && g ? { name: link.name || g.name, relation: link.relation, mobile: g.mobile } : null };
      }),
    };
  }

  private static async inquiries(tenantId: string, date: string): Promise<NonNullable<ReceptionDashboardDto["inquiries"]>> {
    const school = asId(tenantId);
    const due = { tenantId: school, status: { $in: OPEN_INQUIRY }, nextFollowUp: { $ne: null, $lte: date } };
    const [today, followUpsDue, followUps] = await Promise.all([
      Inquiry.countDocuments({ tenantId: school, createdAt: { $gte: new Date(`${date}T00:00:00.000+05:30`), $lte: new Date(`${date}T23:59:59.999+05:30`) } }),
      Inquiry.countDocuments(due),
      Inquiry.find(due).sort({ nextFollowUp: 1, seq: 1 }).limit(RECEPTION_LINES).select("number parentName children.name children.className mobile nextFollowUp").lean(),
    ]);
    return {
      today,
      followUpsDue,
      followUps: followUps.map((q) => ({ id: q._id.toString(), number: q.number, parentName: q.parentName, childName: q.children.map((c) => c.name).join(", "), className: q.children.some((c) => c.className) ? q.children.map((c) => c.className || "Not decided yet").join(", ") : null, mobile: q.mobile, nextFollowUp: q.nextFollowUp! })),
    };
  }
}
