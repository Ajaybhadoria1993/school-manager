import { STUDENT_FORM_FIELDS, type CustomFieldDef, type FieldRules } from "../constants/studentFields";
import { pathOfRule } from "./students";

/**
 * The parts of a student's page that each have their own Edit (2026-12-27, the owner: "jis section m edit krna h wahi edit kru").
 * Each opens a window with the boxes of that part only, and one Save.
 */
export type StudentSection = "personal" | "academic" | "parents" | "address" | "previous" | "ids" | "more" | "fees" | "own";

export const SECTION_TITLES: Record<StudentSection, string> = {
  personal: "Personal Information",
  academic: "Academic Details",
  parents: "Parents and guardians",
  address: "Address",
  previous: "Previous school",
  ids: "IDs and records",
  more: "More details",
  fees: "Fees and transport",
  own: "Your school's own details",
};

const PERSONAL = new Set(["firstName", "lastName", "gender", "dateOfBirth", "admissionDate", "category", "bloodGroup"]);
const ACADEMIC = new Set(["classId", "sectionId", "rollNumber", "house"]);
const IDS = new Set(["aadhaarNumber", "samagraId", "apaarId", "pen", "srNumber", "formNumber"]);
const MORE = new Set(["religion", "nationality", "emergencyMobile", "disability", "medicalNotes"]);

/** The part of the page a box belongs to, by the path its message is shown under ("address.city" is the Address). */
export function sectionOfPath(path: string): StudentSection {
  const root = path.split(".")[0];
  if (PERSONAL.has(root)) return "personal";
  if (ACADEMIC.has(root)) return "academic";
  if (IDS.has(root)) return "ids";
  if (root === "guardians") return "parents";
  if (root === "address") return "address";
  if (root === "previousSchool") return "previous";
  if (root === "custom") return "own";
  if (MORE.has(root)) return "more";
  // RTE, BPL, hosteler, tuition only, fee concession, transport, the school bus, staff ward.
  return "fees";
}

/** The box of a detail of the profile card ("address" is its first line, "bothParents" the parents). */
export function pathOfDetail(key: string): string {
  if (key === "address") return "address.line1";
  if (key === "previousSchool") return "previousSchool.name";
  if (key === "bothParents") return "guardians";
  return key;
}

/**
 * The rules of a section's window: what the page shows can always be filled in there. A detail the school does not ask on Add student
 * ("Not asked" on Manage fields) is still a row of the page, so its box is offered here as optional; needed ones stay needed.
 */
export const openRules = (rules: FieldRules): FieldRules =>
  Object.fromEntries(Object.entries(rules).map(([key, mode]) => [key, mode === "hidden" ? "optional" : mode])) as FieldRules;

const PARENT_LABELS = new Set(["Father and mother", "Parent's name", "Parent's mobile number", "Parent's occupation"]);
const FIXED_LABELS: Record<string, string> = { "Last name": "lastName", Gender: "gender", "Date of birth": "dateOfBirth", "Roll number": "rollNumber" };

/** The part that takes a detail the student lacks (a label of `missing`, the school's own fields by their names). */
export function sectionOfMissing(label: string, custom: readonly CustomFieldDef[]): StudentSection {
  if (PARENT_LABELS.has(label)) return "parents";
  if (FIXED_LABELS[label]) return sectionOfPath(FIXED_LABELS[label]);
  if (custom.some((f) => f.label === label)) return "own";
  const key = STUDENT_FORM_FIELDS.find((f) => f.label === label)?.key;
  return key ? sectionOfPath(pathOfRule(key)) : "personal";
}
