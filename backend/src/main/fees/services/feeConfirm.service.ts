import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Notify } from "../../notifications/services/events";
import { PermissionService } from "../../permissions/services/permission.service";
import { STAFF_MEMBER_ROLES } from "../../staff/constants";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { Student } from "../../students/models/Student";
import { PromotionAfterService } from "../../students/services/promotionAfter.service";
import { fullName } from "../../students/services/shared";
import { Tenant } from "../../tenants/models/Tenant";
import { User } from "../../users/models/User";
import { personOf } from "../../users/services/personOf";
import { DEFAULT_REMINDER } from "../constants";
import { FeeAccount, type IFeeAccount, type ReviewState } from "../models/FeeAccount";
import { FeeReminder } from "../models/FeeReminder";
import { FeeStructure } from "../models/FeeStructure";
import type { ConfirmInput } from "../schemas/fees.schemas";
import { isSystemLine, sumOf, wantedLines } from "./accountCalc";
import { dayOf, lineOf, runningYear, structureCalc, syncAccounts, type FeeYear } from "./accountSync";
import { classLabels, FIGURE_FIELDS, figureOf, STUDENT_FIELDS, structureOf, type StudentLean } from "./accountView";
import { changeAccount, classFeesAgain, editable, ownFeesAgain, type Changer } from "./studentFees.service";

/**
 * The fees that came into a new session for single students, and the school's word on them (2026-12-30, the owner: "session change ho to school
 * admin ko notify aaye, admin confirm kare ki aage wahi fees us bacche ki rakhni hai ya nahi"): fees written for the student, a concession, or
 * payment days of the family's own. They are asked as they were until somebody decides. The school admin decides, and whoever the admin chose
 * by name (`FeeReminder.confirmBy`): one teacher, the accountant, the principal. The bus fee goes on without asking.
 */

/** Something of the student's own is still there: the school may have gone back to the class's fees by hand. */
const OWN = { $or: [{ custom: true }, { discount: { $ne: null } }, { "planDays.0": { $exists: true } }] };
const NOT_A_PERSON = () => ApiError.badRequest("Validation failed", "VALIDATION_ERROR", [{ path: "userIds", message: "Choose from the school's teachers and staff" }]);
/** A student is left as they are, and the page says why. */
const LEFT = (message: string) => ApiError.conflict(message, "FEES_NOT_CONFIRMED");
const DAY_MS = 86_400_000;

export interface ToConfirmDto {
  studentId: string;
  name: string;
  admissionNumber: string;
  classId: string;
  classLabel: string;
  /** The session it came from (the running one when it was given this session). */
  from: string;
  /** "running": given in this session, so there is nothing to decide until the next one starts. */
  state: ReviewState | "running";
  by: string | null;
  at: string | null;
  /** The fees themselves were written for the student. */
  own: boolean;
  concession: { mode: "percent" | "amount"; value: number; on: string[]; reason: string; by: string } | null;
  /** The family's own days for the yearly fee. */
  days: string[];
  /** What the class asks for the session (without the bus and earlier dues), and what this student is asked. Null: the class has no fees yet. */
  classTotal: number | null;
  total: number;
  /** Joined in the middle of the session the fees are from: they may have been for a part of the year. */
  joinedOn: string | null;
}
export interface ConfirmPersonDto {
  userId: string;
  name: string;
  role: string;
  chosen: boolean;
}

export class FeeConfirmService {
  /** The accounts still waiting for an answer, of students who are here (one who may have passed out is asked about once their result is in). */
  private static async waiting(school: Types.ObjectId, year: FeeYear): Promise<Types.ObjectId[]> {
    const accounts = await FeeAccount.find({ tenantId: school, academicYearId: year._id, "review.state": "waiting", ...OWN }).select("studentId").lean();
    if (accounts.length === 0) return [];
    const [here, maybeGone] = await Promise.all([
      Student.find({ tenantId: school, _id: { $in: accounts.map((a) => a.studentId) }, status: "active" }).select("_id").lean(),
      PromotionAfterService.maybeGone(school.toString()),
    ]);
    return here.map((s) => s._id).filter((id) => !maybeGone.has(id.toString()));
  }

  static async waitingCount(tenantId: string): Promise<number> {
    const school = new Types.ObjectId(tenantId);
    const year = await runningYear(school);
    return year ? (await FeeConfirmService.waiting(school, year)).length : 0;
  }

  /**
   * The page: who waits for an answer, what was decided for the others this session, and everyone whose special fees were given in this session
   * (`running`, 2027-01-02, the owner: "jis ki is saal chal rahi hai unko dikhao"): those are asked about when the next session starts.
   */
  static async list(tenantId: string): Promise<{ year: { id: string; name: string } | null; items: ToConfirmDto[]; decided: ToConfirmDto[]; running: ToConfirmDto[] }> {
    const school = new Types.ObjectId(tenantId);
    const year = await runningYear(school);
    if (!year) return { year: null, items: [], decided: [], running: [] };
    await syncAccounts(school, year);
    const inYear = { tenantId: school, academicYearId: year._id };
    const waiting = new Set((await FeeConfirmService.waiting(school, year)).map(String));
    const accounts = await FeeAccount.find({ ...inYear, $or: [{ "review.state": { $in: ["waiting", "kept", "stopped", "changed"] } }, { review: null, ...OWN }] })
      .select(`${FIGURE_FIELDS} planDays review`)
      .lean<IFeeAccount[]>();
    const shown = accounts.filter((a) => a.review?.state !== "waiting" || waiting.has(a.studentId.toString()));
    const ids = shown.map((a) => a.studentId);
    const [students, labels, structures, from] = await Promise.all([
      Student.find({ tenantId: school, _id: { $in: ids }, status: "active" }).select(STUDENT_FIELDS).lean<StudentLean[]>(),
      classLabels(school, year._id, ids),
      FeeStructure.find(inYear).lean(),
      FeeConfirmService.sessionBefore(school, year),
    ]);
    const studentOf = new Map(students.map((s) => [s._id.toString(), s]));
    const structureFor = new Map(structures.map((s) => [s.classId.toString(), s]));
    const rows = shown.flatMap((a): ToConfirmDto[] => {
      const id = a.studentId.toString();
      const student = studentOf.get(id);
      if (!student) return [];
      const structure = structureFor.get(a.classId.toString());
      const session = { startDate: dayOf(year.startDate), endDate: dayOf(year.endDate) };
      // Given this session: what the class asks of this very student, who may have joined after it started.
      const admissionDate = a.review ? session.startDate : dayOf(student.admissionDate);
      const asked = structure?.items.length
        ? wantedLines(structureCalc(structure), { type: a.type, ...session, admissionDate }, a.lines.map(lineOf).filter((l) => l.optional))
        : null;
      const joinedLate = !!from && a.custom && student.admissionDate.getTime() - from.startDate.getTime() > 31 * DAY_MS && student.admissionDate <= from.endDate;
      return [
        {
          studentId: id,
          name: fullName(student),
          admissionNumber: student.admissionNumber,
          classId: a.classId.toString(),
          classLabel: labels.get(id) ?? "",
          from: a.review?.from ?? year.name,
          state: a.review?.state ?? "running",
          by: a.review?.by?.name ?? null,
          at: a.review?.at?.toISOString() ?? null,
          own: a.custom,
          concession: a.discount ? { mode: a.discount.mode, value: a.discount.value, on: (a.discount.parts ?? []).map((p) => p.name), reason: a.discount.reason, by: a.discount.by.name } : null,
          days: (a.planDays ?? []).map((d) => dayOf(d.dueDate)).sort(),
          classTotal: asked && sumOf(asked),
          total: sumOf(figureOf(a, student).lines.filter((l) => !isSystemLine(l)).map((l) => ({ amount: l.net }))),
          joinedOn: joinedLate ? dayOf(student.admissionDate) : null,
        },
      ];
    });
    rows.sort((a, b) => a.classLabel.localeCompare(b.classLabel, undefined, { numeric: true }) || a.name.localeCompare(b.name));
    return { year: { id: year._id.toString(), name: year.name }, items: rows.filter((r) => r.state === "waiting"), decided: rows.filter((r) => r.state !== "waiting" && r.state !== "running"), running: rows.filter((r) => r.state === "running") };
  }

  private static async sessionBefore(school: Types.ObjectId, year: FeeYear) {
    return AcademicYear.findOne({ tenantId: school, startDate: { $lt: year.startDate } }).sort({ startDate: -1 }).select("startDate endDate").lean();
  }

  /**
   * The answer for some students. Kept: nothing changes but that it is settled. Not kept: the class's fees again, and the concession is off;
   * money already paid stays. Either can be changed later: what was not kept comes back from the session before. A student who cannot be
   * changed is left as they are, and said so; one somebody else has answered since the page was read (`was`) is passed over.
   */
  static async decide(tenantId: string, userId: string, input: ConfirmInput): Promise<{ done: number; left: { studentId: string; name: string; why: string }[] }> {
    const school = new Types.ObjectId(tenantId);
    const year = await runningYear(school);
    if (!year) throw ApiError.conflict("Set up the school's academic year first", "NO_ACADEMIC_YEAR");
    const { keep, was } = input;
    if (was === (keep ? "kept" : "stopped")) return { done: 0, left: [] };
    const by = await personOf(userId);
    const open = { tenantId: school, academicYearId: year._id, studentId: { $in: input.studentIds.map((id) => new Types.ObjectId(id)) }, "review.state": was };
    if (keep && was === "waiting") {
      const kept = await FeeAccount.updateMany(open, { $set: { "review.state": "kept", "review.by": by, "review.at": new Date() }, $inc: { __v: 1 } });
      return { done: kept.modifiedCount, left: [] };
    }
    let done = 0;
    const left: { studentId: string; name: string; why: string }[] = [];
    for (const { studentId } of await FeeAccount.find(open).select("studentId").lean()) {
      try {
        let changed = false;
        await changeAccount(
          () => editable(school, studentId.toString()),
          async (held) => {
            changed = held.doc.review?.state === was;
            if (!changed) return;
            if (held.student.status !== "active") throw LEFT("This student has left the school.");
            if (keep) {
              if (!(await ownFeesAgain(school, held))) throw LEFT("Nothing is left to bring back from last session. Change the fees by hand.");
            } else {
              if (!(await structureOf(school, held.doc))?.items.length) throw LEFT("Their class has no fees yet. Set the class's fees first.");
              held.doc.set("discount", null);
              await classFeesAgain(school, held);
            }
            held.doc.set("review", { from: held.doc.review!.from, state: keep ? "kept" : "stopped", by, at: new Date() });
          }
        );
        if (changed) done += 1;
      } catch (err) {
        if (!(err instanceof ApiError) || err.statusCode !== 409) throw err;
        const student = await Student.findOne({ _id: studentId, tenantId: school }).select("firstName lastName").lean();
        left.push({ studentId: studentId.toString(), name: student ? fullName(student) : "", why: err.message });
      }
    }
    return { done, left };
  }

  // ---- who may answer ---------------------------------------------------------------------------------------------------------------------

  /** The teachers and staff who can sign in, with who was chosen. The school admin is not among them: they always may. */
  static async people(tenantId: string): Promise<{ people: ConfirmPersonDto[] }> {
    const school = new Types.ObjectId(tenantId);
    const [saved, staff, teachers, principals] = await Promise.all([
      FeeReminder.findOne({ tenantId: school }).select("confirmBy").lean(),
      StaffMember.find({ tenantId: school, status: { $ne: "inactive" }, userId: { $type: "objectId" } }).select("userId name role roleOther").lean(),
      Teacher.find({ tenantId: school, isActive: true, userId: { $type: "objectId" } }).select("userId name").lean(),
      User.find({ tenantId: school, role: "principal", isActive: true }).select("name").lean(),
    ]);
    const found = new Map<string, { name: string; role: string }>();
    for (const p of principals) found.set(p._id.toString(), { name: p.name, role: "Principal" });
    for (const t of teachers) found.set(t.userId!.toString(), { name: t.name, role: "Teacher" });
    for (const m of staff) found.set(m.userId!.toString(), { name: m.name, role: (m.role === "other" && m.roleOther) || (STAFF_MEMBER_ROLES.find((r) => r.key === m.role)?.label ?? "Staff") });
    const open = await User.find({ _id: { $in: [...found.keys()].map((id) => new Types.ObjectId(id)) }, isActive: true, role: { $ne: "school_admin" } }).select("_id").lean();
    const chosen = new Set((saved?.confirmBy ?? []).map(String));
    const people = open.map((u) => ({ userId: u._id.toString(), ...found.get(u._id.toString())!, chosen: chosen.has(u._id.toString()) }));
    return { people: people.sort((a, b) => a.name.localeCompare(b.name)) };
  }

  /** The school admin's choice, in place of the one before. Whoever is new to it hears of what is waiting. */
  static async savePeople(tenantId: string, userIds: string[]): Promise<{ people: ConfirmPersonDto[] }> {
    const school = new Types.ObjectId(tenantId);
    const { people } = await FeeConfirmService.people(tenantId);
    if (userIds.some((id) => !people.some((p) => p.userId === id))) throw NOT_A_PERSON();
    // A school that never chose keeps the usual fee reminder: the record made here must not switch it off.
    await FeeReminder.updateOne({ tenantId: school }, { $set: { confirmBy: userIds.map((id) => new Types.ObjectId(id)) }, $setOnInsert: { ...DEFAULT_REMINDER } }, { upsert: true });
    const added = userIds.filter((id) => !people.find((p) => p.userId === id)!.chosen);
    if (added.length > 0) await FeeConfirmService.tell(tenantId, added);
    return FeeConfirmService.people(tenantId);
  }

  /** The logins that may answer: the school's administrators (a medium's are the school's), and the people chosen who still may. */
  private static async logins(tenantId: string): Promise<string[]> {
    const school = new Types.ObjectId(tenantId);
    const [saved, tenant] = await Promise.all([FeeReminder.findOne({ tenantId: school }).select("confirmBy").lean(), Tenant.findById(school).select("parentTenantId").lean()]);
    const admins = await User.find({ tenantId: { $in: [school, ...(tenant?.parentTenantId ? [tenant.parentTenantId] : [])] }, role: "school_admin", isActive: true }).select("_id").lean();
    const chosen = await User.find({ _id: { $in: saved?.confirmBy ?? [] }, isActive: true }).select("role tenantId").lean();
    const may = await Promise.all(chosen.map((u) => PermissionService.mayConfirmFees({ userId: u._id.toString(), role: u.role, tenantId })));
    return [...admins.map((u) => u._id.toString()), ...chosen.filter((_, i) => may[i]).map((u) => u._id.toString())];
  }

  /** The bell of whoever may answer, when somebody waits: at the start of the session, and for a person given the power later. */
  static async tell(tenantId: string, only?: string[]): Promise<void> {
    const school = new Types.ObjectId(tenantId);
    const year = await runningYear(school);
    if (!year) return;
    // In a session that has just begun the accounts are made when the fees are first read: those of the students with something of their own are
    // made here, so nobody is missed in the count. Everyone else's wait for that first read, as always.
    const studentIds = await FeeAccount.distinct("studentId", { tenantId: school, academicYearId: { $ne: year._id }, settlement: null, ...OWN });
    if (studentIds.length > 0) await syncAccounts(school, year, { studentIds });
    const count = (await FeeConfirmService.waiting(school, year)).length;
    if (count > 0) Notify.feesToConfirm(tenantId, { year: year.name, students: count, to: only ?? (await FeeConfirmService.logins(tenantId)) });
  }
}

/** Who changes a student's fees by hand: from somebody who may answer, that is the answer; anybody else's change leaves the question open. */
export const changerOf = async (user: { userId: string; role: string; tenantId: string | null }): Promise<Changer> => {
  const [person, confirms] = await Promise.all([personOf(user.userId), PermissionService.mayConfirmFees(user)]);
  return { person, confirms };
};
