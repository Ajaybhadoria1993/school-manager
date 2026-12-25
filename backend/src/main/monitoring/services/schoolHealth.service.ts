import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { LoginDay } from "../../loginActivity/models/LoginDay";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { addDays, daysBetween } from "../../subscription/services/days";
import { ExtraStudents } from "../../subscription/services/extraStudents.service";
import { PricingService } from "../../subscription/services/pricing.service";
import { SubscriptionService } from "../../subscription/services/subscription.service";
import { Tenant } from "../../tenants/models/Tenant";
import { User } from "../../users/models/User";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { HEALTH_DAYS, LOG_KINDS, NO_LOGIN_DAYS, WRONG_PASSWORD_ALERT, type LogKind } from "../constants";
import { SchoolLog } from "../models/SchoolLog";

/** Something about a school worth a look: the page shows each as a badge. */
export type HealthWarning =
  | { code: "noLogin"; days: number | null }
  | { code: "subscriptionDue"; since: string }
  | { code: "newStudentsUnpaid"; students: number; payBy: string; overdue: boolean }
  | { code: "wrongPasswords"; count: number }
  | { code: "suspended" };

type Counts = Record<LogKind, number>;
const noCounts = (): Counts => ({ error: 0, message: 0, payment: 0, activity: 0 });

/** Active teachers and staff of every side of the school (all its mediums and branches), like the students. */
async function peopleOf(root: string) {
  const sides = await recordsOfSchool(root);
  const [teachers, staff] = await Promise.all([
    Promise.all(sides.map((side) => Teacher.countDocuments({ tenantId: side, isActive: true }))),
    Promise.all(sides.map((side) => StaffMember.countDocuments({ tenantId: side, status: "active" }))),
  ]);
  const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
  return { teachers: sum(teachers), staff: sum(staff) };
}

/**
 * Sign-ins kept on the account (`lastLoginAt`), over every side: LoginDay keeps only teachers' and staff's, so the school admin's is here.
 * The last one, and the accounts that signed in from `since` (an India day) on.
 */
async function accountSignIns(root: string, since: string) {
  const sides = await recordsOfSchool(root);
  const from = new Date(`${since}T00:00:00+05:30`);
  const perSide = await Promise.all(
    sides.map((side) =>
      Promise.all([
        User.findOne({ tenantId: side, lastLoginAt: { $exists: true } }).sort({ lastLoginAt: -1 }).select("lastLoginAt").lean(),
        User.find({ tenantId: side, lastLoginAt: { $gte: from } }).select("_id").lean(),
      ])
    )
  );
  let last: Date | null = null;
  for (const [user] of perSide) if (user?.lastLoginAt && (!last || user.lastLoginAt > last)) last = user.lastLoginAt;
  return { last, recent: perSide.flatMap(([, users]) => users.map((u) => u._id.toString())) };
}

/** One session of a school (the same name on every medium is one): its students, how many are active, and how many came in it (not promoted). */
export interface SessionCount {
  name: string;
  status: "active" | "closed";
  startDate: Date;
  students: number;
  active: number;
  admitted: number;
}

/**
 * The school's students over every side: inactive ones, when the last one was added, and each session's count. The active ones are counted by
 * the subscription already (what it pays for).
 */
async function studentsOf(root: string) {
  const sides = await recordsOfSchool(root);
  const perSide = await Promise.all(
    sides.map(async (side) => {
      const [inactive, last, years, counts] = await Promise.all([
        Student.countDocuments({ tenantId: side, status: "inactive" }),
        Student.findOne({ tenantId: side }).sort({ createdAt: -1 }).select("createdAt").lean(),
        AcademicYear.find({ tenantId: side, status: { $ne: "pending" } }).select("name nameKey status startDate").lean(),
        Enrolment.aggregate<{ _id: Types.ObjectId; students: number; active: number; admitted: number }>([
          { $match: { tenantId: side } },
          {
            $group: {
              _id: "$academicYearId",
              students: { $sum: 1 },
              active: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } },
              // A place made by a promotion list names it; an admission does not.
              admitted: { $sum: { $cond: [{ $eq: [{ $ifNull: ["$promotionBatchId", null] }, null] }, 1, 0] } },
            },
          },
        ]),
      ]);
      return { inactive, last: last?.createdAt ?? null, years, counts };
    })
  );
  const sessions = new Map<string, SessionCount>();
  for (const side of perSide) {
    const countOf = new Map(side.counts.map((c) => [c._id.toString(), c]));
    for (const year of side.years) {
      const c = countOf.get(year._id.toString());
      const was = sessions.get(year.nameKey);
      const status = year.status === "active" || was?.status === "active" ? "active" : "closed";
      sessions.set(year.nameKey, {
        name: year.name,
        status,
        startDate: was && was.startDate < year.startDate ? was.startDate : year.startDate,
        students: (was?.students ?? 0) + (c?.students ?? 0),
        active: (was?.active ?? 0) + (c?.active ?? 0),
        admitted: (was?.admitted ?? 0) + (c?.admitted ?? 0),
      });
    }
  }
  const list = [...sessions.values()].sort((a, b) => b.startDate.getTime() - a.startDate.getTime());
  const lastAdded = perSide.map((s) => s.last).filter((d): d is Date => d !== null).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  return {
    inactive: perSide.reduce((sum, s) => sum + s.inactive, 0),
    lastAddedAt: lastAdded,
    current: list.find((y) => y.status === "active") ?? null,
    sessions: list,
  };
}

/**
 * The super admin's School health (docs/school-health.md): for every approved school its active students, teachers and staff, who signed in, the
 * logs of the last HEALTH_DAYS days by kind, and what is worth a look. Read only.
 */
export class SchoolHealth {
  static async overview() {
    const today = indiaNow().date;
    const since = addDays(today, -(HEALTH_DAYS - 1));
    const [{ items: schools }, pricing, suspended, logRows] = await Promise.all([
      SubscriptionService.schools(),
      PricingService.get(),
      Tenant.find({ approvalStatus: "approved", parentTenantId: null, isActive: false }).select("_id").lean(),
      SchoolLog.aggregate<{ _id: { tenantId: Types.ObjectId | null; kind: LogKind }; count: number }>([
        { $match: { day: { $gte: since } } },
        { $group: { _id: { tenantId: "$tenantId", kind: "$kind" }, count: { $sum: "$count" } } },
      ]),
    ]);
    const off = new Set(suspended.map((s) => s._id.toString()));
    const logsOf = new Map<string, Counts>();
    for (const row of logRows) {
      const key = row._id.tenantId?.toString() ?? "platform";
      const counts = logsOf.get(key) ?? noCounts();
      counts[row._id.kind] += row.count;
      logsOf.set(key, counts);
    }
    // Wrong passwords today: one row for each account (the login keeps them so).
    const wrong = await SchoolLog.aggregate<{ _id: Types.ObjectId; most: number }>([
      { $match: { day: today, kind: "activity", source: "login", tenantId: { $ne: null } } },
      { $group: { _id: "$tenantId", most: { $max: "$count" } } },
    ]);
    const wrongOf = new Map(wrong.map((w) => [w._id.toString(), w.most]));

    const rows = await Promise.all(
      schools.map(async (school) => {
        const root = school.id;
        const [people, studentInfo, last, loginUsers, accounts, extra] = await Promise.all([
          peopleOf(root),
          studentsOf(root),
          LoginDay.findOne({ tenantId: new Types.ObjectId(root) }).sort({ lastAt: -1 }).select("lastAt").lean(),
          LoginDay.distinct("userId", { tenantId: new Types.ObjectId(root), day: { $gte: since } }),
          accountSignIns(root, since),
          ExtraStudents.due(root, pricing, async () => school.students, { write: false, today }),
        ]);
        const fromDays = last?.lastAt ?? null;
        const lastSignIn = fromDays && accounts.last ? (fromDays > accounts.last ? fromDays : accounts.last) : (fromDays ?? accounts.last);
        // One person counted once, whether LoginDay, the account or both have them.
        const users = new Set([...loginUsers.map((id) => id.toString()), ...accounts.recent]);
        const quietDays = lastSignIn ? daysBetween(new Date(lastSignIn.getTime() + 330 * 60_000).toISOString().slice(0, 10), today) : null;
        const warnings: HealthWarning[] = [];
        if (off.has(root)) warnings.push({ code: "suspended" });
        if (quietDays === null || quietDays >= NO_LOGIN_DAYS) warnings.push({ code: "noLogin", days: quietDays });
        if (school.state === "due") warnings.push({ code: "subscriptionDue", since: school.validTill });
        if (extra) warnings.push({ code: "newStudentsUnpaid", students: extra.students, payBy: extra.payBy, overdue: extra.overdue });
        const wrongToday = wrongOf.get(root) ?? 0;
        if (wrongToday >= WRONG_PASSWORD_ALERT) warnings.push({ code: "wrongPasswords", count: wrongToday });
        return {
          id: root,
          name: school.name,
          state: school.state,
          students: school.students,
          /** Inactive students, when the last student was added, the session running now and every session's count. */
          inactiveStudents: studentInfo.inactive,
          lastStudentAddedAt: studentInfo.lastAddedAt,
          currentSession: studentInfo.current,
          sessions: studentInfo.sessions,
          teachers: people.teachers,
          staff: people.staff,
          lastSignIn,
          /** People who signed in in the last HEALTH_DAYS days. */
          activeUsers: users.size,
          logs: logsOf.get(root) ?? noCounts(),
          warnings,
        };
      })
    );
    // Schools that need a look first: warnings and errors, then by name.
    const weight = (r: (typeof rows)[number]) => r.warnings.length * 10 + r.logs.error + r.logs.payment + r.logs.message;
    rows.sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name));

    const total = (kind: LogKind) => [...logsOf.values()].reduce((sum, c) => sum + c[kind], 0);
    return {
      days: HEALTH_DAYS,
      totals: {
        schools: rows.length,
        needLook: rows.filter((r) => r.warnings.length > 0 || r.logs.error > 0 || r.logs.payment > 0).length,
        ...Object.fromEntries(LOG_KINDS.map((kind) => [kind, total(kind)])),
        /** Failures about no one school (the server, a job for every school). */
        platform: Object.values(logsOf.get("platform") ?? noCounts()).reduce((a, b) => a + b, 0),
      },
      schools: rows,
    };
  }
}
