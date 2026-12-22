import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { seatsHeldBySections } from "../../academics/services/seats";
import { Guardian } from "../models/Guardian";
import { Student } from "../models/Student";
import { needsForClass, STUDENT_FORM_FIELDS, type SchoolNeeds } from "../constants";
import {
  customIssues,
  importAdmissionNumberSchema,
  importStudentSchema,
  RULE_OF_PATH,
  type AdmissionInput,
  type ImportStudentsInput,
} from "../schemas/students.schemas";
import { AdmissionService, type AdmissionYear } from "./admission.service";
import { classNameOf } from "./classNames";
import { missingFrom } from "./missingDetails";
import { classSeatsTaken, seatsTaken } from "./placement";
import { StudentSettingsService } from "./settings.service";
import { fullName } from "./shared";

type Problem = { path: string; message: string };

/** What happened to one row of a file: in a check, whether it can be admitted; in an import, whether it was. */
export interface ImportRowResult {
  /** The row's number in the file, as sent. */
  row: number;
  ok: boolean;
  /** The refusal's code when a rule of the admission said no (SECTION_FULL, DUPLICATE_STUDENT, ADMISSION_NUMBER_TAKEN...). */
  code?: string;
  /** Why it cannot be (or was not) admitted, by box ("firstName", "guardians.0.mobile"...; "" for the row as a whole). */
  errors: Problem[];
  /** Things the person should know that do not stop the admission (a parent already in the school is linked, a wrong value was left out). */
  warnings: string[];
  /** What the student still lacks (a bulk upload never stops for it): the student's page lists the same (services/missingDetails.ts). */
  missing?: string[];
  /** Import only: the student who was admitted. */
  student?: { id: string; name: string; admissionNumber: string };
}

/**
 * A section whose seats were raised because the file brought more students than it had seats (and the class's, when its sections no
 * longer fitted); or, with no section, a class that has none and whose own seats were raised the same way.
 */
export interface SeatsRaised {
  classId: string;
  className: string;
  /** Null when it is a class with no sections that was raised (then `from` and `to` are the class's own seats). */
  sectionId: string | null;
  sectionName: string | null;
  sectionCount: number;
  /** The section's (or the class's own) seats before and after. */
  from: number;
  to: number;
  /** The class's seats before and after; null when the class had room enough and was not changed. */
  classFrom: number | null;
  classTo: number | null;
}

export interface ImportResult {
  dryRun: boolean;
  results: ImportRowResult[];
  /** Rows that can be (check) or were (import) admitted, and the others. */
  ok: number;
  failed: number;
  /** Import with `allowOverCapacity` only: the sections that were given more seats so that everyone admitted has one. Empty otherwise. */
  seatsRaised: SeatsRaised[];
}

const tidy = (text: string) => text.trim().replace(/\s+/g, " ");
const fromIssues = (issues: { path: (string | number)[]; message: string }[]): Problem[] =>
  issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));

/** A refusal of the admission rules, as the row's problems (the same words as the admission form gets). */
function fromApiError(err: ApiError): Problem[] {
  // The same child twice: the server's sentence names the student already admitted, which says more than "may already be admitted".
  if (err.code === "DUPLICATE_STUDENT") return [{ path: "", message: err.message }];
  const details = Array.isArray(err.details) ? (err.details as Partial<Problem>[]) : [];
  const listed = details.filter((d): d is Problem => typeof d.path === "string" && typeof d.message === "string").map(({ path, message }) => ({ path, message }));
  return listed.length > 0 ? listed : [{ path: "", message: err.message }];
}

/** The sections (once each) that the admitted rows of this request were put in. */
function sectionsOfAdmitted(input: ImportStudentsInput, results: ImportRowResult[]): string[] {
  const admitted = new Set(results.filter((r) => r.ok).map((r) => r.row));
  return [...new Set(input.rows.filter((r) => admitted.has(r.row) && r.student.sectionId).map((r) => String(r.student.sectionId)))];
}

/** The classes (once each) that admitted rows went into with no section: they sit in the class itself. */
function classesOfAdmitted(input: ImportStudentsInput, results: ImportRowResult[]): string[] {
  const admitted = new Set(results.filter((r) => r.ok).map((r) => r.row));
  return [...new Set(input.rows.filter((r) => admitted.has(r.row) && !r.student.sectionId && r.student.classId).map((r) => String(r.student.classId)))];
}


/** The boxes a row cannot do without: with no name or no class there is no student to admit. Every other box is left out when it is wrong. */
const HARD_BOXES = new Set(["firstName", "classId"]);
/** The most boxes of one row that are dropped one by one before the row is given up on (a safety stop, never reached by a real row). */
const MAX_DROPS = 60;

const BOX_LABELS: Record<string, string> = {
  gender: "Gender",
  dateOfBirth: "Date of birth",
  lastName: "Last name",
  admissionDate: "Admission date",
  category: "Category",
  bloodGroup: "Blood group",
  rollNumber: "Roll number",
  address: "Address",
  previousSchool: "Previous school",
  guardians: "Parents",
};
const GUARDIAN_LABELS: Record<string, string> = {
  name: "Parent's name",
  mobile: "Parent's mobile number",
  alternateMobile: "Parent's other number",
  email: "Parent's email",
  relation: "Parent's relation",
  occupation: "Parent's occupation",
};

/** A box's path ("guardians.0.mobile", "address.pincode") in the words of the form. */
function labelOfBox(path: (string | number)[], custom: { key: string; label: string }[]): string {
  const [first, second, third] = path;
  if (first === "guardians") return GUARDIAN_LABELS[String(third)] ?? "Parents";
  if (first === "custom") return custom.find((f) => f.key === second)?.label ?? String(second);
  const rule = RULE_OF_PATH[path.join(".")] ?? String(first);
  return STUDENT_FORM_FIELDS.find((f) => f.key === rule)?.label ?? BOX_LABELS[String(first)] ?? String(first);
}

type Loose = Record<string, unknown>;

/** Takes the value at `path` out of the row; false when there was nothing there. */
function takeOut(root: Loose, path: (string | number)[]): boolean {
  let at: unknown = root;
  for (const key of path.slice(0, -1)) {
    if (!at || typeof at !== "object") return false;
    at = (at as Loose)[String(key)];
  }
  const last = String(path[path.length - 1]);
  if (!at || typeof at !== "object" || (at as Loose)[last] === undefined) return false;
  delete (at as Loose)[last];
  return true;
}

/**
 * The row as the schema will read it: a parent with a mobile number and no name is called by the relation ("Father"), one primary
 * parent is chosen (the first with a mobile number), a last name of spaces is none.
 */
function tidyRow(student: Loose): Loose {
  const row: Loose = { ...student };
  if (!Array.isArray(row.guardians)) return row;
  const guardians = (row.guardians as unknown[]).filter((g): g is Loose => !!g && typeof g === "object").map((g) => ({ ...g }));
  for (const g of guardians) if (typeof g.name !== "string" || !g.name.trim()) g.name = typeof g.relation === "string" && g.relation ? g.relation : "Guardian";
  const primary = Math.max(0, guardians.findIndex((g) => g.mobile));
  guardians.forEach((g, i) => (g.isPrimary = i === primary));
  row.guardians = guardians;
  return row;
}

/**
 * One row of a bulk upload as an admission that never stops for a missing or wrong detail (the owner's rule, 2026-12-17): only a first name
 * and a class are needed. A box that is given and wrong (a mobile of 5 digits, a state that does not exist, a birthday that makes the
 * student 36) is taken out of the row and said in a warning; the student is admitted without it and their page lists it as missing.
 */
function readRow(
  raw: Loose,
  custom: { key: string; label: string }[],
  allowOverCapacity: boolean,
  customFields: Parameters<typeof customIssues>[1]
): { student: AdmissionInput; warnings: string[] } | { errors: Problem[] } {
  const warnings: string[] = [];
  const row = tidyRow(raw);
  for (let drops = 0; drops <= MAX_DROPS; drops += 1) {
    const parsed = importStudentSchema.safeParse({ ...row, allowOverCapacity, confirmNotDuplicate: false });
    const issues = parsed.success
      ? customIssues(parsed.data.custom, customFields, "format").map((i) => ({ path: i.path, message: i.message }))
      : parsed.error.issues.map((i) => ({ path: i.path, message: i.message }));
    if (parsed.success && issues.length === 0) return { student: parsed.data, warnings };
    const hard = issues.filter((i) => HARD_BOXES.has(String(i.path[0])));
    if (hard.length > 0) return { errors: fromIssues(hard) };
    for (const issue of issues) {
      const [first, second, third] = issue.path;
      warnings.push(`${labelOfBox(issue.path, custom)}: ${issue.message} (left empty)`);
      if (first === "guardians" && issue.path.length === 1 && Array.isArray(row.guardians) && row.guardians.length > 4) {
        row.guardians = (row.guardians as unknown[]).slice(0, 4);
        continue;
      }
      // Two fathers: the second is a guardian. Any other wrong box is taken out, and when it is already gone, the box around it.
      if (first === "guardians" && third === "relation" && Array.isArray(row.guardians)) {
        const g = (row.guardians as Loose[])[Number(second)];
        if (g) {
          g.relation = "Guardian";
          continue;
        }
      }
      let path = issue.path;
      while (path.length > 0 && !takeOut(row, path)) path = path.slice(0, -1);
      if (path.length === 0) return { errors: fromIssues([issue]) };
    }
  }
  return { errors: [{ path: "", message: "This row could not be read" }] };
}

/** The warnings of an admitted row, and whose brother or sister the child is when a parent was already in the school. */
const withSiblings = (warnings: string[], siblings: string[]) => (siblings.length > 0 ? [...warnings, `Sibling of ${siblings.join(", ")} (the same parent).`] : warnings);

export class ImportService {
  /**
   * A part of a bulk import (up to 100 rows), one row after another. Each row is an admission like the form's, checked by the same
   * schema and the same rules (AdmissionService.plan; what the school made mandatory included), with two differences that suit a
   * school bringing in the students it already has:
   *  - a parent whose mobile number the school already has is LINKED to the child as they are saved (never copied, never changed), and
   *    the row says so in a warning: the second, third... child of a family, or a brother in the same file;
   *  - the school may keep the admission number it already gave the student.
   * A row that cannot be admitted is reported and the others go on. With `dryRun` nothing is written (seats are only counted at the
   * import, where `allowOverCapacity` is the person's answer to "some sections would go over their seats"). A school with no academic
   * year is refused as a whole (409 NO_ACTIVE_YEAR).
   */
  static async run(tenantId: string, input: ImportStudentsInput): Promise<ImportResult> {
    const school = new Types.ObjectId(tenantId);
    const year = await AdmissionService.activeYear(school);
    const needs = await StudentSettingsService.needs(tenantId);
    // The name of each class a row goes into, read once (rows of one file go into few classes).
    const classes = new Map<string, string | null>();
    const className = async (classId: string) => {
      if (!classes.has(classId)) classes.set(classId, await classNameOf(school, classId));
      return classes.get(classId) ?? null;
    };
    const results: ImportRowResult[] = [];
    // The form numbers taken by the rows above (a number may be on one row of a file only).
    const formsInFile = new Map<string, number>();
    for (const row of input.rows) results.push(await ImportService.one(tenantId, school, year, row, input, needs, className, formsInFile));
    const ok = results.filter((r) => r.ok).length;
    // The person said to go over the seats: nobody sits beyond them, the seats grow to hold everyone who was admitted.
    const seatsRaised =
      !input.dryRun && input.allowOverCapacity
        ? [
            ...(await ImportService.raiseSeats(school, year, sectionsOfAdmitted(input, results))),
            ...(await ImportService.raiseClassSeats(school, year, classesOfAdmitted(input, results))),
          ]
        : [];
    return { dryRun: input.dryRun, results, ok, failed: results.length - ok, seatsRaised };
  }

  /**
   * The same for a class that has no sections: its own seats grow to the students it has now, when it has more than seats (a class whose
   * seats are not set is left alone). A class that has sections is raised through them (`raiseSeats`).
   */
  private static async raiseClassSeats(school: Types.ObjectId, year: AdmissionYear, classIds: string[]): Promise<SeatsRaised[]> {
    const raised: SeatsRaised[] = [];
    for (const classId of classIds) {
      if (await Section.exists({ tenantId: school, classId, academicYearId: year._id })) continue;
      const klass = await SchoolClass.findOne({ _id: classId, tenantId: school }).select("name capacity").lean();
      if (!klass || klass.capacity == null) continue;
      const students = await classSeatsTaken(school, year._id, klass._id);
      if (students <= klass.capacity) continue;
      await SchoolClass.updateOne({ _id: klass._id, tenantId: school }, { $set: { capacity: students } });
      raised.push({ classId, className: klass.name, sectionId: null, sectionName: null, sectionCount: 0, from: klass.capacity, to: students, classFrom: null, classTo: null });
    }
    return raised;
  }

  /**
   * Gives each of these sections as many seats as it has students now, when it has more students than seats (a section with no seat
   * limit is left alone), and the class as many as its sections hold together, when they no longer fit in it. A section is never
   * given fewer seats, and a class is never given fewer.
   */
  private static async raiseSeats(school: Types.ObjectId, year: AdmissionYear, sectionIds: string[]): Promise<SeatsRaised[]> {
    const raised: SeatsRaised[] = [];
    for (const sectionId of sectionIds) {
      const section = await Section.findOne({ _id: sectionId, tenantId: school, academicYearId: year._id }).select("classId name capacity").lean();
      if (!section || section.capacity == null) continue;
      const students = await seatsTaken(school, year._id, section._id);
      if (students <= section.capacity) continue;
      await Section.updateOne({ _id: section._id, tenantId: school }, { $set: { capacity: students } });

      const klass = await SchoolClass.findOne({ _id: section.classId, tenantId: school }).select("name capacity").lean();
      const held = await seatsHeldBySections(school.toString(), section.classId.toString(), year._id);
      const classRaised = !!klass && klass.capacity != null && held > klass.capacity;
      if (classRaised) await SchoolClass.updateOne({ _id: klass._id, tenantId: school }, { $set: { capacity: held } });
      raised.push({
        classId: section.classId.toString(),
        className: klass?.name ?? "",
        sectionId: section._id.toString(),
        sectionName: section.name,
        sectionCount: await Section.countDocuments({ tenantId: school, classId: section.classId, academicYearId: year._id }),
        from: section.capacity,
        to: students,
        classFrom: classRaised ? klass.capacity! : null,
        classTo: classRaised ? held : null,
      });
    }
    return raised;
  }

  private static async one(
    tenantId: string,
    school: Types.ObjectId,
    year: AdmissionYear,
    row: ImportStudentsInput["rows"][number],
    input: ImportStudentsInput,
    needs: SchoolNeeds,
    className: (classId: string) => Promise<string | null>,
    formsInFile: Map<string, number>
  ): Promise<ImportRowResult> {
    const errors: Problem[] = [];
    const warnings: string[] = [];

    // The school's own number, when it is fine; a number that is not is said and the next one of the software is used.
    let admissionNumber: string | null = null;
    if (row.admissionNumber !== undefined && row.admissionNumber !== null && row.admissionNumber !== "") {
      const parsed = importAdmissionNumberSchema.safeParse(row.admissionNumber);
      if (parsed.success) admissionNumber = parsed.data;
      else warnings.push(`Admission number: ${parsed.error.issues[0]?.message ?? "not usable"} (the software gives its own)`);
    }
    const read = readRow(row.student as Loose, needs.custom, input.allowOverCapacity, needs.custom);
    if ("errors" in read) return { row: row.row, ok: false, errors: read.errors, warnings };
    warnings.push(...read.warnings);

    const student: AdmissionInput = read.student;
    // A form number already on an earlier row of this file: said now, in the preview too (the school's own students are checked by the admission).
    const form = student.formNumber ?? null;
    const earlier = form ? formsInFile.get(form) : undefined;
    if (form && earlier !== undefined) {
      const message = `Form number ${form} is also on row ${earlier} of this file. Use another number`;
      return { row: row.row, ok: false, code: "FORM_NUMBER_TAKEN", errors: [{ path: "formNumber", message }], warnings };
    }
    // A parent the school already has (another child, or a brother earlier in this file) is linked as saved.
    const occupations = new Map<number, string | null>();
    // Another child of a parent the school already has is a brother or a sister: said on the row once it is admitted.
    const siblings: string[] = [];
    for (const [index, guardian] of student.guardians.entries()) {
      if (guardian.guardianId || !guardian.mobile) continue;
      const existing = await Guardian.findOne({ tenantId: school, mobile: guardian.mobile }).select("name occupation").lean();
      if (!existing) continue;
      // The number is one parent record (the login), the shared parent is never changed by a file; a name or detail in the file that is not
      // theirs is this child's own (another father on a relative's number, 2026-12-22): the admission keeps it on the child's link.
      student.guardians[index] = { ...guardian, guardianId: existing._id.toString(), updateDetails: false, name: tidy(guardian.name) || existing.name };
      occupations.set(index, tidy(guardian.occupation ?? "") || (existing.occupation ?? null));
      const otherName = tidy(guardian.name) && tidy(guardian.name).toLowerCase() !== existing.name.toLowerCase() ? ` ${guardian.name} is kept as this child's own ${guardian.relation.toLowerCase()}.` : "";
      warnings.push(`${existing.name} (${guardian.mobile}) is already in your school: linked as saved.${otherName}`);
      const others = await Student.find({ tenantId: school, "guardians.guardianId": existing._id }).select("firstName lastName").limit(3).lean();
      for (const other of others) if (!siblings.includes(fullName(other))) siblings.push(fullName(other));
    }

    // What the student still lacks of what every student has and of what the school made mandatory (Manage fields), by the row's class:
    // never a reason to refuse the row, listed on the student to be filled in later.
    const missing = missingFrom(
      {
        ...student,
        rollNumber: student.rollNumber ?? null,
        guardians: student.guardians.map((g, i) => ({ relation: g.relation, name: g.name, mobile: g.mobile ?? null, occupation: occupations.has(i) ? occupations.get(i) : (g.occupation ?? null) })),
      },
      await className(student.classId),
      needs
    );

    try {
      if (input.dryRun) {
        // Every check of an admission, without the seats (they are counted for the whole file on the screen) and without writing.
        await AdmissionService.plan(school, year, { ...student, allowOverCapacity: true }, admissionNumber);
        if (form) formsInFile.set(form, row.row);
        return { row: row.row, ok: true, errors, warnings: withSiblings(warnings, siblings), missing };
      }
      const made = await AdmissionService.admitOne(tenantId, student, { admissionNumber });
      if (form) formsInFile.set(form, row.row);
      return { row: row.row, ok: true, errors, warnings: withSiblings(warnings, siblings), missing, student: { id: made.id.toString(), name: made.name, admissionNumber: made.admissionNumber } };
    } catch (err) {
      if (err instanceof ApiError) return { row: row.row, ok: false, code: err.code, errors: fromApiError(err), warnings };
      throw err;
    }
  }
}
