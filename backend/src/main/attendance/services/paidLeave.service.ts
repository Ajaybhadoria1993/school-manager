import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { STAFF_MEMBER_ROLES } from "../../staff/constants";
import { PaidLeaveRule, type IPaidLeaveRule, type PaidLeavePerson } from "../models/PaidLeaveRule";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

export interface PaidLeaveSplit {
  allowed: number;
  /** Days of paid leave used (a half day that took half a day of leave is 0.5), the leave days that were not paid, and what the year still has. */
  used: number;
  unpaid: number;
  left: number;
  /** Of `used`, the part that half days took. */
  usedFromHalfDays: number;
  /** Each month: what was paid (`fromHalfDays` of it by half days), the leave not paid, and what the month could still pay (the month's limit and the year's pool, whichever is less). */
  months: { month: string; paid: number; fromHalfDays: number; unpaid: number; halfDays: number; halvesPaid: number; left: number }[];
}

/**
 * Of the leave a person took, the days that are paid, in the order they were taken (`months` oldest first): a month pays at most `perMonth` days when
 * the school says so, and the year at most `allowed`. In a month the full days of leave come first; then, when the school says a half day takes half a
 * day of leave (`halfDayUsesLeave`), each half day takes half a day while there is room. What is not covered is not paid.
 */
export function splitPaidLeave(allowed: number, months: { month: string; leave: number; halfDays?: number }[], rule: { perMonth?: number | null; halfDayUsesLeave?: boolean } = {}): PaidLeaveSplit {
  let remaining = allowed;
  let used = 0;
  let unpaid = 0;
  let usedFromHalfDays = 0;
  const split = months.map((m) => {
    const halfDays = m.halfDays ?? 0;
    const monthRoom = Math.min(remaining, rule.perMonth ?? Infinity);
    let room = monthRoom;
    const full = Math.min(m.leave, room);
    room -= full;
    const halvesPaid = rule.halfDayUsesLeave ? Math.min(halfDays, Math.floor(room / 0.5)) : 0;
    const paid = full + halvesPaid * 0.5;
    remaining -= paid;
    used += paid;
    unpaid += m.leave - full;
    usedFromHalfDays += halvesPaid * 0.5;
    return { month: m.month, paid, fromHalfDays: halvesPaid * 0.5, unpaid: m.leave - full, halfDays, halvesPaid, left: monthRoom - paid };
  });
  // What a month could still pay is never more than the session has left now.
  const left = allowed - used;
  return { allowed, used, unpaid, left, usedFromHalfDays, months: split.map((m) => ({ ...m, left: Math.min(m.left, left) })) };
}

export interface PaidLeaveInput {
  teacherDays: number;
  teacherPerMonth: number | null;
  staffDays: number;
  staffPerMonth: number | null;
  roles: { role: string; days: number; perMonth: number | null }[];
  extras: { personType: PaidLeavePerson; personId: string; days: number }[];
  halfDayCut: number;
  halfDayUsesLeave: boolean;
}

/** The school's paid leave rule: read, set, and the days one person gets from it. */
export class PaidLeaveService {
  static async rule(tenantId: string) {
    return PaidLeaveRule.findOne({ tenantId: asId(tenantId) }).lean<IPaidLeaveRule | null>();
  }

  /** The paid days a year of one person under a rule (the teachers' number, or their role's, else the staff number, and their own extra) and the most a month may pay. */
  static allowanceOf(rule: IPaidLeaveRule, person: { type: PaidLeavePerson; id: string; role?: string | null }) {
    const role = person.type === "staff" ? rule.roles.find((r) => r.role === person.role) : undefined;
    const base = person.type === "teacher" ? rule.teacherDays : (role?.days ?? rule.staffDays);
    const perMonth = person.type === "teacher" ? (rule.teacherPerMonth ?? null) : role ? (role.perMonth ?? null) : (rule.staffPerMonth ?? null);
    const extra = rule.extras.find((e) => e.personType === person.type && e.personId.toString() === person.id)?.days ?? 0;
    return { allowed: base + extra, perMonth };
  }

  /** What the school page shows: the numbers and, for each extra, the person's name. */
  static async get(tenantId: string) {
    const school = asId(tenantId);
    const rule = await PaidLeaveService.rule(tenantId);
    if (!rule) return { set: false, teacherDays: 0, teacherPerMonth: null as number | null, staffDays: 0, staffPerMonth: null as number | null, halfDayCut: 0, halfDayUsesLeave: false, roles: [] as { role: string; days: number; perMonth: number | null }[], extras: [] as { personType: PaidLeavePerson; personId: string; name: string; days: number }[] };
    const teacherIds = rule.extras.filter((e) => e.personType === "teacher").map((e) => e.personId);
    const staffIds = rule.extras.filter((e) => e.personType === "staff").map((e) => e.personId);
    const [teachers, staff] = await Promise.all([
      teacherIds.length ? Teacher.find({ tenantId: school, _id: { $in: teacherIds } }).select("name").lean() : [],
      staffIds.length ? StaffMember.find({ tenantId: school, _id: { $in: staffIds } }).select("name").lean() : [],
    ]);
    const names = new Map([...teachers, ...staff].map((p) => [p._id.toString(), p.name]));
    return {
      set: true,
      teacherDays: rule.teacherDays,
      teacherPerMonth: rule.teacherPerMonth ?? null,
      staffDays: rule.staffDays,
      staffPerMonth: rule.staffPerMonth ?? null,
      halfDayCut: rule.halfDayCut ?? 0,
      halfDayUsesLeave: rule.halfDayUsesLeave ?? false,
      roles: rule.roles.map((r) => ({ role: r.role, days: r.days, perMonth: r.perMonth ?? null })),
      extras: rule.extras.map((e) => ({ personType: e.personType, personId: e.personId.toString(), name: names.get(e.personId.toString()) ?? "", days: e.days })),
    };
  }

  /** Writes the whole rule. Every person must be the school's own (404 first), and nobody may be named twice. */
  static async set(tenantId: string, userId: string, input: PaidLeaveInput) {
    const school = asId(tenantId);
    const roleKeys = new Set(STAFF_MEMBER_ROLES.map((r) => r.key as string));
    const seenRoles = new Set<string>();
    for (const r of input.roles) {
      if (!roleKeys.has(r.role)) throw ApiError.badRequest("Choose a role of the list", "PAID_LEAVE_BAD_ROLE");
      if (seenRoles.has(r.role)) throw ApiError.badRequest("A role is in the rule once", "PAID_LEAVE_DUPLICATE");
      seenRoles.add(r.role);
    }
    const teacherIds = input.extras.filter((e) => e.personType === "teacher").map((e) => asId(e.personId));
    const staffIds = input.extras.filter((e) => e.personType === "staff").map((e) => asId(e.personId));
    const [teachers, staff] = await Promise.all([
      teacherIds.length ? Teacher.countDocuments({ tenantId: school, _id: { $in: teacherIds } }) : 0,
      staffIds.length ? StaffMember.countDocuments({ tenantId: school, _id: { $in: staffIds } }) : 0,
    ]);
    if (teachers !== new Set(teacherIds.map(String)).size || staff !== new Set(staffIds.map(String)).size) throw ApiError.notFound("Person not found", "PERSON_NOT_FOUND");
    const seen = new Set(input.extras.map((e) => `${e.personType}:${e.personId}`));
    if (seen.size !== input.extras.length) throw ApiError.badRequest("A person is in the rule once", "PAID_LEAVE_DUPLICATE");
    await PaidLeaveRule.updateOne(
      { tenantId: school },
      { $set: { teacherDays: input.teacherDays, teacherPerMonth: input.teacherPerMonth, staffDays: input.staffDays, staffPerMonth: input.staffPerMonth, halfDayCut: input.halfDayCut, halfDayUsesLeave: input.halfDayUsesLeave, roles: input.roles, extras: input.extras.map((e) => ({ ...e, personId: asId(e.personId) })), updatedBy: userId } },
      { upsert: true }
    );
    return PaidLeaveService.get(tenantId);
  }
}
