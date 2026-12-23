import { Types } from "mongoose";
import { needsForClass, STUDENT_FORM_FIELDS, type SchoolNeeds } from "../constants";
import { Guardian, type IGuardian } from "../models/Guardian";
import { Student, type IStudent } from "../models/Student";
import { customIssues, missingForSchool, RULE_OF_PATH, type AdmitStudentInput } from "../schemas/students.schemas";
import { parentNameOf } from "./shared";

/**
 * What a student still lacks (2026-12-17, the owner's rule: a bulk upload takes a student with only a name and a class, and the school
 * fills the rest in later): the details every student has (last name, gender, birthday, a parent and the parent's mobile number) and
 * what the school made mandatory on Manage fields, in the words of the form's labels. Worked out each time, never stored, so it follows
 * every change to the student and to the school's own choices. An empty list is a complete student.
 * The roll number is one of them (2026-12-17, the owner's rule: every student has one, whether the admission gave it or the school
 * gives it on the student's page): `rollNumber` is the one of this year's enrolment, and undefined when the student has no place this
 * year (nothing to ask).
 */
export function missingOf(
  student: Pick<IStudent, "lastName" | "gender" | "dateOfBirth" | "address" | "guardians"> & Partial<IStudent>,
  guardians: Pick<IGuardian, "_id" | "name" | "mobile" | "occupation">[],
  className: string | null,
  needs: SchoolNeeds,
  rollNumber?: number | null
): string[] {
  const byId = new Map(guardians.map((g) => [g._id.toString(), g]));
  const linked = student.guardians.flatMap((link) => {
    const g = byId.get(link.guardianId.toString());
    return g ? [{ relation: link.relation, name: parentNameOf(link, g), mobile: g.mobile, occupation: link.occupation || g.occupation }] : [];
  });
  return missingFrom({ ...student, guardians: linked, rollNumber }, className, needs);
}

/** A student's details as they are checked: the parents as they are (name, relation, mobile, occupation), the rest as stored or as sent. */
export interface Facts {
  lastName?: string | null;
  gender?: string | null;
  dateOfBirth?: Date | null;
  address?: object | null;
  custom?: Record<string, unknown> | null;
  /** This year's roll number (null: none given); undefined: not known or no place this year, so not asked. */
  rollNumber?: number | null;
  guardians: { relation: string; name: string; mobile?: string | null; occupation?: string | null }[];
  [detail: string]: unknown;
}

/** What these details still lack (see `missingOf`): the same list for a saved student and for a row a bulk upload is about to save. */
export function missingFrom(student: Facts, className: string | null, needs: SchoolNeeds): string[] {
  const linked = student.guardians;
  const out: string[] = [];
  const add = (label: string) => {
    if (!out.includes(label)) out.push(label);
  };
  if (!student.lastName?.trim()) add("Last name");
  if (!student.gender) add("Gender");
  if (!student.dateOfBirth) add("Date of birth");
  if (student.rollNumber === null) add("Roll number");

  if (linked.length === 0) add("Parent's name");
  if (!linked.some((g) => g.mobile)) add("Parent's mobile number");

  const forClass = needsForClass(needs, className);
  const labelOf = new Map<string, string>(STUDENT_FORM_FIELDS.map((f) => [f.key, f.label]));
  const customLabel = new Map(forClass.custom.map((f) => [f.key, f.label]));
  const asked = { ...student, address: student.address ?? {}, guardians: linked } as unknown as AdmitStudentInput;
  const issues = [...missingForSchool(asked, forClass.rules), ...customIssues(student.custom ?? {}, forClass.custom, "admit")];
  for (const { path } of issues) {
    const [first, second] = path;
    if (first === "custom") add(customLabel.get(String(second)) ?? String(second));
    else if (first === "guardians") add(second === undefined ? "Father and mother" : path[2] === "name" ? "Parent's name" : path[2] === "mobile" ? "Parent's mobile number" : "Parent's occupation");
    else add(labelOf.get(RULE_OF_PATH[path.join(".")] ?? String(first)) ?? String(first));
  }
  return out;
}

/** The same for many students at once (a page of the list): two reads, whatever the number. By student id. */
export async function missingForStudents(
  school: Types.ObjectId,
  studentIds: Types.ObjectId[],
  classNames: Map<string, string | null>,
  needs: SchoolNeeds,
  /** Each student's roll number this year (null: none); a student not in it has no place this year. */
  rolls: Map<string, number | null> = new Map()
): Promise<Map<string, string[]>> {
  const students = await Student.find({ tenantId: school, _id: { $in: studentIds } }).lean();
  const guardians = await Guardian.find({ tenantId: school, _id: { $in: students.flatMap((s) => s.guardians.map((g) => g.guardianId)) } })
    .select("name mobile occupation")
    .lean();
  return new Map(students.map((s) => [s._id.toString(), missingOf(s, guardians, classNames.get(s._id.toString()) ?? null, needs, rolls.get(s._id.toString()))]));
}
