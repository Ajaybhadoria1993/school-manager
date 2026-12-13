import { Types } from "mongoose";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import type { IStudent } from "../models/Student";
import { invalid } from "./shared";

/**
 * A child or relative of the school's own staff (2026-12-07, owner: "Add student mein optional rakho ki woh is school ke kisi staff ya teacher
 * ka bachcha ya relative hai, naam batao; fir fees mein dikhega"). Chosen when the student is admitted or changed; the student's fees show it,
 * and the school may give its own fees or a discount there. Only the link is kept: who, a teacher or a staff member, child or relative.
 */
export const STAFF_WARD_KINDS = ["teacher", "staff"] as const;
export const STAFF_WARD_RELATIONS = ["child", "relative"] as const;
export type StaffWardInput = { personId: string; kind: (typeof STAFF_WARD_KINDS)[number]; relation: (typeof STAFF_WARD_RELATIONS)[number] };

/** The school's teachers and staff working now, to choose from (a staff member who also teaches is listed once, as staff). */
export async function staffChoices(school: Types.ObjectId) {
  const [teachers, staff] = await Promise.all([
    Teacher.find({ tenantId: school, isActive: true }).select("name designation").lean(),
    StaffMember.find({ tenantId: school, status: { $ne: "inactive" } }).select("name role roleOther teacherId").lean(),
  ]);
  const teaching = new Set(staff.flatMap((s) => (s.teacherId ? [s.teacherId.toString()] : [])));
  const out = [
    ...teachers.filter((t) => !teaching.has(t._id.toString())).map((t) => ({ personId: t._id.toString(), kind: "teacher" as const, name: t.name, post: t.designation ?? "Teacher" })),
    ...staff.map((s) => ({ personId: s._id.toString(), kind: "staff" as const, name: s.name, post: s.roleOther ?? s.role.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) })),
  ];
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The link to keep for what was chosen (null: none), the person's name read from the school's own records. */
export async function staffWardOf(school: Types.ObjectId, input: StaffWardInput | null): Promise<IStudent["staffWard"]> {
  if (!input) return null;
  const id = new Types.ObjectId(input.personId);
  const person =
    input.kind === "teacher"
      ? await Teacher.findOne({ tenantId: school, _id: id }).select("name").lean()
      : await StaffMember.findOne({ tenantId: school, _id: id }).select("name").lean();
  if (!person) throw invalid("staffWard.personId", "Choose a teacher or staff member of your school");
  return { personId: id, kind: input.kind, name: person.name, relation: input.relation };
}

export const staffWardDto = (w: IStudent["staffWard"] | undefined) => (w ? { personId: w.personId.toString(), kind: w.kind, name: w.name, relation: w.relation } : null);
