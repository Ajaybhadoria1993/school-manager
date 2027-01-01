import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { calendarDayOf } from "../../academics/services/academicYear.service";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { sectionCounts, sectionedName } from "../../academics/sectionName";
import type { Relation, STUDENT_MARKS, StudentMark } from "../constants";
import type { IGuardian } from "../models/Guardian";
import type { IStudent } from "../models/Student";
import { Enrolment } from "../models/Enrolment";

/** The shapes that leave the API. Ids are strings, days are calendar days ("2026-04-01"), internal keys stay inside. */

/** Where a student sits this year: the class, the section (null for a class with no sections) and the roll number. */
export interface PlaceDto {
  enrolmentId: string;
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  /** How many sections the class has that year: with one (or none) the section is not named anywhere (`placeTitle`). */
  sectionCount: number;
  rollNumber: number | null;
}

export interface GuardianSummaryDto {
  id: string;
  name: string;
  relation: Relation;
  mobile: string | null;
}

/** A row of the student list. */
export interface StudentRowDto {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  gender: IStudent["gender"];
  admissionNumber: string;
  /** null for a student a bulk upload brought without one (filled in later). */
  dateOfBirth: string | null;
  admissionDate: string;
  status: IStudent["status"];
  /** The number of the student's form in the office file; the list only (the search finds it, the table shows it). */
  formNumber?: string | null;
  /** How many details the student still lacks (services/missingDetails.ts); 0 is a complete student. The list only. */
  missingCount?: number;
  /** The student's photo as a `data:` address, or null when none is saved. The list only. */
  photo?: string | null;
  /** This year's place; null for a student who has none this year. */
  place: PlaceDto | null;
  primaryGuardian: GuardianSummaryDto | null;
  /** The father's name (the list only, 2026-12-30): with the class, it tells children of one name apart. null when no father is given. */
  fatherName?: string | null;
}

/** A guardian as a student's page shows them: their own details and how they are related to this child. */
export interface StudentGuardianDto {
  id: string;
  name: string;
  relation: Relation;
  isPrimary: boolean;
  mobile: string | null;
  /** The number was proved by an OTP (the parent app's sign-in, not built yet). Always false today. */
  mobileVerified: boolean;
  alternateMobile: string | null;
  email: string | null;
  occupation: string | null;
  /** This child has details of their own for this parent (another name than the number's parent): a change to them is for this child only. */
  own: boolean;
}

/** Another child of one of this student's guardians. */
export interface SiblingDto {
  id: string;
  name: string;
  admissionNumber: string;
  className: string | null;
  sectionName: string | null;
  sectionCount: number;
  /** What they are to the student looked at; null when nobody said. */
  familyRelation?: string | null;
}

type Relative = { familyRelation?: string | null; gender?: string | null; createdAt: Date };

/** The word for a brother or sister (or a cousin) by the gender of the one it names; a word the school typed stays as typed. */
export const wordFor = (said: string, gender: string | null | undefined) => {
  if (said === "Brother" || said === "Sister") return gender === "Male" ? "Brother" : gender === "Female" ? "Sister" : "Brother or sister";
  if (said === "Cousin brother" || said === "Cousin sister") return gender === "Male" ? "Cousin brother" : gender === "Female" ? "Cousin sister" : "Cousin";
  return said;
};

/** What `other` is to `student`. It was said of whichever of the two was added later, so for the other direction it is turned round. */
export function relationBetween(student: Relative, other: Relative): string | null {
  const later = other.createdAt > student.createdAt ? other : student;
  if (!later.familyRelation) return null;
  return later === other ? later.familyRelation : wordFor(later.familyRelation, other.gender);
}

/** A brother or sister, or one nobody said a relation for: not a cousin or any other relative. */
export const isBrotherOrSister = (relation: string | null) => relation === null || ["Brother", "Sister", "Brother or sister"].includes(relation);

/** One year of the student's history. */
export interface EnrolmentDto {
  id: string;
  academicYear: { id: string; name: string; status: string } | null;
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  /** How many sections the class had that year (one: the section is not named). */
  sectionCount: number;
  rollNumber: number | null;
  status: string;
  enrolledAt: string;
  /** This is the current academic year's. */
  current: boolean;
}

/** Where a student sat, with the names as they were written then. */
export interface PlaceSnapshotDto {
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  sectionCount: number;
  rollNumber: number | null;
}

/** One movement of a student: moved to another class, section or roll number, or transferred out to another school. */
export interface MoveDto {
  id: string;
  kind: "moved" | "transferred_out";
  at: string;
  reason: string | null;
  academicYear: { id: string; name: string } | null;
  from: PlaceSnapshotDto | null;
  to: PlaceSnapshotDto | null;
  /** The transfer certificate details of a transfer out. */
  school: { schoolName: string; tcNumber: string | null; tcDate: string | null; remarks: string | null } | null;
  by: { name: string; role: string };
}

/** The records a school may keep about a student besides the core ones (each needed, optional or not asked, as the school decides). */
export const RECORD_FIELDS = [
  "aadhaarNumber",
  "samagraId",
  "apaarId",
  "pen",
  "srNumber",
  "formNumber",
  "house",
  "religion",
  "nationality",
  "emergencyMobile",
  "disability",
  "medicalNotes",
  "feeConcession",
  "transportRoute",
  "transportStop",
] as const satisfies readonly (keyof IStudent)[];
export type RecordField = (typeof RECORD_FIELDS)[number];
export type StudentRecordsDto = { [K in RecordField]: IStudent[K] } & Record<(typeof STUDENT_MARKS)[StudentMark], boolean>;

/** The records of a student as they leave the API (and as they are written: each not given = null, the ticks false). */
export function recordsOf(source: Partial<Record<RecordField, unknown>> & { [K in (typeof STUDENT_MARKS)[StudentMark]]?: boolean | null }): StudentRecordsDto {
  const out = Object.fromEntries(RECORD_FIELDS.map((key) => [key, source[key] ?? null])) as { [K in RecordField]: IStudent[K] };
  return { ...out, rteSeat: !!source.rteSeat, bpl: !!source.bpl, hosteler: !!source.hosteler, tuitionOnly: !!source.tuitionOnly };
}

type CustomAnswer = string | number | boolean;

/**
 * The answers to the school's own fields as they are kept (already checked against the school's fields by `customIssues`, so every key
 * is one of them and every answer has its kind): text tidied, a number, a day as "2026-04-01", yes / no, a choice. An answer not given
 * (null, "") is `cleared` (a change takes it away; an admission skips it).
 */
export function customAnswersOf(answers: Record<string, unknown> | undefined): { set: Record<string, CustomAnswer>; cleared: string[] } {
  const set: Record<string, CustomAnswer> = {};
  const cleared: string[] = [];
  for (const [key, value] of Object.entries(answers ?? {})) {
    if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) cleared.push(key);
    else if (typeof value === "number" || typeof value === "boolean") set[key] = value;
    else set[key] = String(value).trim().replace(/\s+/g, " ");
  }
  return { set, cleared };
}

/** A student's answers as they leave the API: what is kept, by key (an empty object when none). */
export const customOf = (custom: unknown): Record<string, CustomAnswer> => (custom && typeof custom === "object" ? { ...(custom as Record<string, CustomAnswer>) } : {});

/** An address as it is written and as it leaves the API: every part that is not given is null. */
export const addressOf = (a: Partial<IStudent["address"]> | null | undefined): IStudent["address"] => ({
  line1: a?.line1 ?? null,
  line2: a?.line2 ?? null,
  city: a?.city ?? null,
  state: a?.state ?? null,
  pincode: a?.pincode ?? null,
});

/** 409: this Aadhaar number is already another student's (one child, one number). */
export const aadhaarTaken = (aadhaarNumber: string, holder?: Pick<IStudent, "firstName" | "lastName" | "admissionNumber"> & Partial<Pick<IStudent, "status">>) => {
  const message = holder
    ? `Aadhaar number ${aadhaarNumber} is already ${fullName(holder)}'s (${holder.admissionNumber})${holder.status === "inactive" ? ", who is inactive (make them active again instead)" : ""}`
    : `Aadhaar number ${aadhaarNumber} is already used in your school`;
  return ApiError.conflict(`${message}.`, "AADHAAR_TAKEN", [{ path: "aadhaarNumber", message }]);
};

/** 409: this form number is already another student's (one form in the office, one student). */
export const formNumberTaken = (formNumber: string, holder?: Pick<IStudent, "firstName" | "lastName" | "admissionNumber">) => {
  const message = holder
    ? `Form number ${formNumber} is already ${fullName(holder)}'s (${holder.admissionNumber}). Use another number`
    : `Form number ${formNumber} is already used in your school. Use another number`;
  return ApiError.conflict(`${message}.`, "FORM_NUMBER_TAKEN", [{ path: "formNumber", message }]);
};

export interface StudentDetailDto extends Omit<StudentRowDto, "primaryGuardian" | "formNumber">, StudentRecordsDto {
  address: IStudent["address"];
  bloodGroup: IStudent["bloodGroup"];
  category: IStudent["category"];
  previousSchool: { name: string; lastClass: string | null; tcNumber: string | null; tcDate: string | null } | null;
  staffWard: { personId: string; kind: "teacher" | "staff"; name: string; relation: "child" | "relative" } | null;
  /** The school bus the child rides (the route, the stop they board at and the vehicle); null when none. */
  bus: { routeId: string; routeName: string; stop: string; vehicle: string | null } | null;
  /** The answers to the school's own fields, by their key. */
  custom: Record<string, string | number | boolean>;
  guardians: StudentGuardianDto[];
  /** What the student still lacks, in the form's words (services/missingDetails.ts); empty for a complete student. */
  missing: string[];
  /** Every year, newest first. */
  enrolments: EnrolmentDto[];
  siblings: SiblingDto[];
  /** When, by whom and why the student was made inactive; null for an active student. */
  inactive: {
    at: string;
    by: { name: string; role: string };
    reason: string | null;
    transfer: { schoolName: string; tcNumber: string | null; tcDate: string | null; remarks: string | null } | null;
  } | null;
  /** The moves and transfers of this student, newest first. */
  moves: MoveDto[];
  createdAt: string;
}

/** A guardian found by their mobile number, with the children they already have at the school. */
export interface GuardianMatchDto {
  id: string;
  name: string;
  mobile: string | null;
  alternateMobile: string | null;
  email: string | null;
  occupation: string | null;
  /** Every child of theirs here, one who has left too (their number is still on that record). */
  children: (SiblingDto & { relation: Relation; inactive?: boolean })[];
}

/** A child known by one name has no last name: no space is left behind. */
export const fullName = (s: Pick<IStudent, "firstName" | "lastName">) => `${s.firstName} ${s.lastName}`.trim();
/** "asha verma": what the search and the duplicate check compare. */
export const nameKeyOf = (firstName: string, lastName: string) => `${firstName} ${lastName}`.trim().toLowerCase().replace(/\s+/g, " ");

/** The details a child can hold of their own parent (the number, the login, is always the shared parent's). */
export const OWN_PARENT_KEYS = ["name", "occupation", "email", "alternateMobile"] as const;
export type OwnParentKey = (typeof OWN_PARENT_KEYS)[number];
type OwnOf = Partial<Record<OwnParentKey, string | null>>;

/** A parent as THIS child has them: the child's own details where the link holds them, the shared parent's for the rest. */
export function parentOf<G extends Pick<IGuardian, OwnParentKey>>(link: OwnOf | undefined, guardian: G): G {
  if (!link) return guardian;
  return {
    ...guardian,
    name: link.name || guardian.name,
    occupation: link.occupation || guardian.occupation,
    email: link.email || guardian.email,
    alternateMobile: link.alternateMobile || guardian.alternateMobile,
  };
}

/** The father's, mother's... name for this child (the link's own when it has one). */
export const parentNameOf = (link: OwnOf | undefined, guardian: { name: string }) => link?.name || guardian.name;

/** The details a request gives for a parent already in the school, kept on the link only where they differ from the shared parent's. */
export function ownDetailsOf(given: OwnOf, guardian: Pick<IGuardian, OwnParentKey>): Partial<Record<OwnParentKey, string>> {
  const own: Partial<Record<OwnParentKey, string>> = {};
  for (const key of OWN_PARENT_KEYS) {
    const value = (given[key] ?? "").trim().replace(/\s+/g, " ");
    const saved = (guardian[key] ?? "").trim();
    if (!value || value.toLowerCase() === saved.toLowerCase()) continue;
    own[key] = key === "email" ? value.toLowerCase() : value;
  }
  return own;
}

export const toGuardianDto = (g: IGuardian, link: { relation: Relation; isPrimary: boolean } & OwnOf): StudentGuardianDto => {
  const view = parentOf(link, g);
  return {
    id: g._id.toString(),
    name: view.name,
    relation: link.relation,
    isPrimary: link.isPrimary,
    mobile: g.mobile ?? null,
    mobileVerified: !!g.mobileVerifiedAt,
    alternateMobile: view.alternateMobile ?? null,
    email: view.email ?? null,
    occupation: view.occupation ?? null,
    own: OWN_PARENT_KEYS.some((key) => !!link[key]),
  };
};

/** "Class 5" for a class with one section or none, "Class 5A" when it has more (`sectionedName`, academics/sectionName.ts). */
export const placeTitle = (className: string, sectionName: string | null, sectionCount: number) => sectionedName(className, sectionName, sectionCount);

/**
 * Where each of these students sits in the given year, by student id, with the class and section names. A student with no
 * enrolment that year is absent from the map.
 */
export async function placesOf(
  tenantId: Types.ObjectId,
  academicYearId: Types.ObjectId | null,
  studentIds: Types.ObjectId[]
): Promise<Map<string, PlaceDto>> {
  const places = new Map<string, PlaceDto>();
  if (!academicYearId || studentIds.length === 0) return places;
  const enrolments = await Enrolment.find({ tenantId, academicYearId, studentId: { $in: studentIds } }).lean();
  const [classes, sections] = await Promise.all([
    SchoolClass.find({ tenantId, _id: { $in: enrolments.map((e) => e.classId) } }).select("name").lean(),
    // Every section of these classes that year: their names, and how many each class has (one section is not named).
    Section.find({ tenantId, academicYearId, classId: { $in: enrolments.map((e) => e.classId) } }).select("name classId").lean(),
  ]);
  const className = new Map(classes.map((c) => [c._id.toString(), c.name]));
  const sectionName = new Map(sections.map((s) => [s._id.toString(), s.name]));
  const counts = sectionCounts(sections);
  for (const e of enrolments) {
    places.set(e.studentId.toString(), {
      enrolmentId: e._id.toString(),
      classId: e.classId.toString(),
      className: className.get(e.classId.toString()) ?? "Deleted class",
      sectionId: e.sectionId ? e.sectionId.toString() : null,
      sectionName: e.sectionId ? (sectionName.get(e.sectionId.toString()) ?? null) : null,
      sectionCount: counts.get(e.classId.toString()) ?? 0,
      rollNumber: e.rollNumber ?? null,
    });
  }
  return places;
}

export const day = (date: Date) => calendarDayOf(date);

/** 409 for a school that has no current academic year: nothing can be admitted until it names one (on the dashboard). */
export const NO_ACTIVE_YEAR = () =>
  ApiError.conflict(
    "Your school has no current academic year yet, so students cannot be admitted. Set it up from the dashboard first (the \"Set up your current academic year\" card).",
    "NO_ACTIVE_YEAR"
  );

export const STUDENT_NOT_FOUND = () => ApiError.notFound("Student not found", "STUDENT_NOT_FOUND");
export const GUARDIAN_NOT_FOUND = () => ApiError.notFound("Guardian not found", "GUARDIAN_NOT_FOUND");

/** A validation answer from a service, in the same shape as the request validator's (400 VALIDATION_ERROR, one entry per box). */
export const invalid = (path: string, message: string) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path, message }]);

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
