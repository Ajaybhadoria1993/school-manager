/** The Students module (backend/src/main/students): shapes as the API sends them. Days are calendar days, "2026-04-01". */

import type { MarkField, StudentMark } from "../constants/studentMarks";
import type { StudentType } from "./fees";

export type Gender = "Male" | "Female" | "Other";
export type Relation = "Father" | "Mother" | "Guardian" | "Other";

/** Where a student sits this year. `sectionId` is null for a class that is not split into sections. */
export interface StudentPlace {
  enrolmentId: string;
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
  sectionCount: number;
  rollNumber: number | null;
}

/** Each part may be empty when the school does not need it (its fields, on Students > Export). */
export interface StudentAddress {
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
}

/** The records a school may keep about a student (each needed, optional or not asked, as the school decides). */
export interface StudentRecords {
  aadhaarNumber: string | null;
  samagraId: string | null;
  apaarId: string | null;
  pen: string | null;
  srNumber: string | null;
  formNumber: string | null;
  /** The house (a group such as Blue House) the student belongs to. */
  house: string | null;
  religion: string | null;
  nationality: string | null;
  emergencyMobile: string | null;
  disability: string | null;
  medicalNotes: string | null;
  feeConcession: string | null;
  transportRoute: string | null;
  transportStop: string | null;
  rteSeat: boolean;
  bpl: boolean;
  hosteler: boolean;
  tuitionOnly: boolean;
}
export type RecordTextKey = Exclude<keyof StudentRecords, MarkField>;

export interface PreviousSchool {
  name: string;
  lastClass: string | null;
  tcNumber: string | null;
  tcDate: string | null;
}

/** A row of the student list. */
export interface StudentRow {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  gender: Gender | null;
  /** Made by the server ("ADM-2026-0001"), never typed, never changed. */
  admissionNumber: string;
  /** null for a student an upload brought without one: filled in later. */
  dateOfBirth: string | null;
  admissionDate: string;
  status: "active" | "inactive";
  /** The number of the student's form in the office file (the list only: the search finds it). */
  formNumber?: string | null;
  /** How many details the student still lacks (the list only); 0 or none is a complete student. */
  missingCount?: number;
  /** The student's photo as a `data:` address (the list only); null when none is saved. */
  photo?: string | null;
  place: StudentPlace | null;
  primaryGuardian: { id: string; name: string; relation: Relation; mobile: string | null } | null;
  /** The father's name (the list, 2026-12-30): with the class it tells children of one name apart. */
  fatherName?: string | null;
}

/** A guardian as a student's page shows them: their details and how they are related to THIS child. */
export interface StudentGuardian {
  id: string;
  name: string;
  relation: Relation;
  isPrimary: boolean;
  mobile: string | null;
  /** Proved by an OTP (the parent app's sign-in, not built yet). */
  mobileVerified: boolean;
  alternateMobile: string | null;
  email: string | null;
  occupation: string | null;
  /** This child's own name and details differ from the shared parent's (a brother's child on the same number). */
  own?: boolean;
}

/** Another child of one of the student's guardians. */
export interface Sibling {
  /** What they are to the student looked at ("Sister", "Cousin brother"...). */
  familyRelation?: string | null;
  id: string;
  name: string;
  admissionNumber: string;
  className: string | null;
  sectionName: string | null;
  /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
  sectionCount: number;
}

/** One academic year of the student's history. */
export interface Enrolment {
  id: string;
  academicYear: { id: string; name: string; status: string } | null;
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
  sectionCount: number;
  rollNumber: number | null;
  status: string;
  enrolledAt: string;
  current: boolean;
}

/** A child or relative of the school's own teacher or staff member (2026-12-07, owner): shown on the fees. */
export interface StaffWard {
  personId: string;
  kind: "teacher" | "staff";
  name: string;
  relation: "child" | "relative";
}
/** The school bus a student rides (on their page). */
export interface StudentBus {
  routeId: string;
  routeName: string;
  stop: string;
  vehicle: string | null;
}
/** An open bus route to put a new student on (GET /students/bus-choices). */
export interface BusChoice {
  id: string;
  name: string;
  vehicle: string | null;
  stops: string[];
}
/** A teacher or staff member to choose from (GET /students/staff-choices). */
export interface StaffChoice {
  personId: string;
  kind: "teacher" | "staff";
  name: string;
  post: string;
}
export type StaffWardInput = Omit<StaffWard, "name">;

/** The student who already has a form number (the live check while it is typed). */
export interface FormNumberHolder {
  name: string;
  admissionNumber: string;
  inactive: boolean;
}

export interface StudentDetail extends Omit<StudentRow, "primaryGuardian" | "formNumber">, StudentRecords {
  /** What the student still lacks, in the form's words (the same names as the boxes of the form); empty for a complete student. */
  missing: string[];
  staffWard?: StaffWard | null;
  /** The school bus the child rides; null when none. */
  bus?: StudentBus | null;
  address: StudentAddress;
  bloodGroup: string | null;
  category: string | null;
  previousSchool: PreviousSchool | null;
  /** The answers to the school's own fields, by their key (a day as "2026-04-01"). */
  custom: CustomAnswers;
  /** The primary guardian first. */
  guardians: StudentGuardian[];
  /** Newest year first. */
  enrolments: Enrolment[];
  siblings: Sibling[];
  /** When, by whom and why the student was made inactive; null for an active student. */
  inactive: { at: string; by: { name: string; role: string }; reason: string | null; transfer: TransferSchool | null } | null;
  /** The moves and transfers of this student, newest first. */
  moves: StudentMove[];
  createdAt: string;
}

/** A guardian the school already has, found by their mobile number, with their children here. */
export interface GuardianMatch {
  id: string;
  name: string;
  mobile: string | null;
  alternateMobile: string | null;
  email: string | null;
  occupation: string | null;
  children: (Sibling & { relation: Relation; inactive?: boolean })[];
}

export type StudentSort = "class" | "name" | "admissionNumber" | "admissionDate";

/** What the student list is asked: the server searches, filters, sorts and pages. */
export interface StudentListQuery {
  /** Part of a name or of an admission number. */
  q?: string;
  classId?: string;
  /** A department's id, or "none" for the classes in no department: the students of the classes in it. */
  departmentId?: string;
  /** A section's id, or "none" for a class without sections. */
  sectionId?: string;
  gender?: Gender;
  /** `year`: only the students admitted on a day of the year shown (the New admissions tab). */
  admitted?: "year";
  /** Only the RTE students, the BPL ones, the hostelers, or those who only come for tuition. */
  mark?: StudentMark;
  sort?: StudentSort;
  dir?: "asc" | "desc";
  page?: number;
  limit?: number;
}

export interface StudentPage {
  /** The year the list is about; null when the school has none (nothing can be admitted until it has one). */
  academicYear: { id: string; name: string } | null;
  items: StudentRow[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** How full one section of this year is; `seatsLeft` is null for a section with no limit. */
export interface SectionLoad {
  sectionId: string;
  classId: string;
  capacity: number | null;
  enrolled: number;
  seatsLeft: number | null;
  /** The roll number after the highest one given in the section this year (1 when none yet); null past the last (12 digits). */
  nextRollNumber: number | null;
}

/** GET /students/roll-check: who has a roll number this year (the one who clashes, and the ones of other classes with the same number). */
export interface RollCheck {
  sameSection: { id: string; name: string } | null;
  others: { id: string; name: string; className: string; sectionName: string | null }[];
}
export interface RollCheckQuery {
  rollNumber: number;
  classId: string;
  sectionId?: string;
  /** The student whose own box it is. */
  studentId?: string;
}

export interface StudentCapacity {
  academicYear: { id: string; name: string } | null;
  sections: SectionLoad[];
  /** `nextRollNumber`: for a class without sections (its students sit in the class as a whole). */
  classes: { classId: string; enrolled: number; nextRollNumber: number | null }[];
  totals: {
    students: number;
    seats: number;
    seatsLeft: number;
    fullSections: number;
    /** Of those students, the ones admitted on a day of this year (the New admissions tab). */
    newAdmissions: number;
    /** Every inactive student of the school (the Inactive tab). */
    inactive: number;
  };
}

/** One guardian of an admission: new, or one the school has (`guardianId`, kept as they are unless `updateDetails`). */
export interface GuardianInput {
  guardianId?: string;
  updateDetails?: boolean;
  name: string;
  relation: Relation;
  isPrimary: boolean;
  mobile?: string;
  alternateMobile?: string;
  email?: string;
  occupation?: string;
}

/** Answers to the school's own fields, by key: text, a number, a day ("2026-04-01"), yes / no, a choice. */
export type CustomAnswers = Record<string, string | number | boolean>;

/** The records as they are sent: a text left empty is not sent (an admission) or null (a change clears it). */
export type RecordsInput = { [K in RecordTextKey]?: string | null } & { [K in MarkField]?: boolean };

export interface AdmitStudentInput extends RecordsInput {
  /** How the child is related to the children their (already known) parent has here. */
  familyRelation?: string;
  /** The school bus the child takes: the route and the stop they board at. */
  busRouteId?: string;
  busStop?: string;
  firstName: string;
  lastName: string;
  gender: Gender;
  dateOfBirth: string;
  admissionDate?: string;
  address?: { line1?: string; line2?: string; city?: string; state?: string; pincode?: string };
  bloodGroup?: string;
  category?: string;
  previousSchool?: { name?: string; lastClass?: string; tcNumber?: string; tcDate?: string };
  staffWard?: StaffWardInput;
  classId: string;
  sectionId: string | null;
  rollNumber?: number | null;
  /** A new student, or one who was already in the school (their fees differ). */
  studentType?: StudentType;
  guardians: GuardianInput[];
  /** The school's own fields that are answered. */
  custom?: CustomAnswers;
  allowOverCapacity?: boolean;
  /** The section (or the class, when it has no sections) is full: raise its seats to this number, then admit. */
  raiseSeatsTo?: number;
  confirmNotDuplicate?: boolean;
}

/** A change to the student's own details: only what is sent changes (null clears an optional one). */
export interface UpdateStudentInput extends RecordsInput {
  firstName?: string;
  lastName?: string;
  gender?: Gender;
  dateOfBirth?: string;
  admissionDate?: string;
  address?: AdmitStudentInput["address"];
  bloodGroup?: string | null;
  category?: string | null;
  previousSchool?: AdmitStudentInput["previousSchool"] | null;
  staffWard?: StaffWardInput | null;
  /** A route and the stop to put the child on it (or change it); both null take them off the bus. */
  busRouteId?: string | null;
  busStop?: string | null;
  /** Only the answers that changed; null takes one away. */
  custom?: Record<string, string | number | boolean | null>;
}

export interface MoveStudentInput {
  classId?: string;
  sectionId?: string | null;
  rollNumber?: number | null;
  allowOverCapacity?: boolean;
  /** The place is full: raise its seats to this number, then move the student in. */
  raiseSeatsTo?: number;
  /** Why (optional): kept in the student's moves with who moved them and when. */
  reason?: string;
}

/** A student leaving for another school: its name and, when the school has them, the transfer certificate's number and day, and a remark. */
export interface TransferOutInput {
  schoolName: string;
  tcNumber?: string;
  /** "2026-10-20". */
  tcDate?: string;
  remarks?: string;
}

/** Where a student sat, with the names as they were written then. */
export interface PlaceSnapshot {
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
  sectionCount: number;
  rollNumber: number | null;
}

/** One movement of a student: moved to another class, section or roll number, or transferred out to another school. */
export interface StudentMove {
  id: string;
  kind: "moved" | "transferred_out";
  at: string;
  reason: string | null;
  academicYear: { id: string; name: string } | null;
  from: PlaceSnapshot | null;
  to: PlaceSnapshot | null;
  school: TransferSchool | null;
  by: { name: string; role: string };
}

export interface TransferSchool {
  schoolName: string;
  tcNumber: string | null;
  tcDate: string | null;
  remarks: string | null;
}

/** An uploaded students file as the server read it: its column titles and every filled row, as text, with its row number. */
export interface ImportSheet {
  fileName: string;
  sheetName: string;
  headerRow: number;
  headers: string[];
  rows: { row: number; cells: string[] }[];
  /** Sheets of the workbook that hold a table but were not read. */
  skippedSheets?: string[];
}

/**
 * A file made for one class, or for one section of it: every student of it is of that class (and section). `sectionId` null means any
 * section of the class (the students are shared between them). No target at all is a file for the whole school, each row naming its class.
 */
export interface ImportTarget {
  classId: string;
  sectionId: string | null;
}

/** One row sent to be checked or admitted: an admission body, its row number in the file, and the school's own admission number. */
export interface ImportRowInput {
  row: number;
  admissionNumber?: string;
  student: AdmitStudentInput;
}

export interface ImportRowResult {
  row: number;
  ok: boolean;
  /** The refusal's code (SECTION_FULL, DUPLICATE_STUDENT, ADMISSION_NUMBER_TAKEN...); none for a row whose boxes are wrong. */
  code?: string;
  /** By box ("firstName", "guardians.0.mobile"...; "" for the row as a whole). */
  errors: { path: string; message: string }[];
  warnings: string[];
  /** What the student still lacks (an upload is never stopped by it): the student's page lists the same. */
  missing?: string[];
  student?: { id: string; name: string; admissionNumber: string };
}

/** A section whose seats were raised by an upload that brought more students than it had seats (the class's too, when its sections no longer fitted); or a class with no sections whose own seats were raised (`sectionId` is then null). */
export interface SeatsRaised {
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
  sectionCount: number;
  from: number;
  to: number;
  /** The class's seats before and after; null when the class was not changed. */
  classFrom: number | null;
  classTo: number | null;
}

export interface ImportResult {
  dryRun: boolean;
  results: ImportRowResult[];
  ok: number;
  failed: number;
  seatsRaised: SeatsRaised[];
}

/**
 * How a row of a file meets a student the school already has: `same` (the same child: not uploaded again), `maybe` (the same name and
 * birthday, another parent's mobile: it may be another child), `number` / `aadhaar` (the admission number, or the Aadhaar number, of a
 * DIFFERENT child: the row needs a fix).
 */
export type ImportMatchKind = "same" | "maybe" | "number" | "aadhaar";

/** One row of a file asked about before anything is uploaded: only what tells one child from another. */
/** What the school's admission needs of a bulk upload row: its settings of Manage fields. */
export interface ImportNeeds {
  rules: import("../constants/studentFields").FieldRules;
  custom: import("../constants/studentFields").CustomFieldDef[];
}

/** A stream of Class 11 or 12 the school does not have yet, to be added. */
export interface StreamAsk {
  key: string;
  number: 11 | 12;
  /** As a file writes it; "" when it is not named yet (Add student). */
  asked: string;
  /** How many students of the file are waiting for it. */
  students?: number;
}

/** What was done about a stream asked for: the class its students go to. */
export interface StreamAnswer {
  key: string;
  number: 11 | 12;
  asked: string;
  className: string;
  classId: string;
}

export interface ImportMatchRow {
  row: number;
  firstName: string;
  lastName: string;
  /** "2016-05-14"; none for a row with no birthday (it is matched on its name and its father's name). */
  dateOfBirth?: string;
  /** The father's name: the same name with the same father is the same child. */
  fatherName?: string;
  mobile?: string;
  admissionNumber?: string;
  aadhaarNumber?: string;
}

export interface ImportMatch {
  row: number;
  kind: ImportMatchKind;
  student: {
    id: string;
    name: string;
    admissionNumber: string;
    dateOfBirth: string | null;
    className: string | null;
    sectionName: string | null;
    /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
    sectionCount: number;
    inactive: boolean;
  };
}

/** A parent added to a student who has none (POST /students/:id/guardians): the first one is the primary contact. */
/** A student whose parent's number another student has: how they are related, or a number of their own (Make active). */
export interface ReactivateRelation {
  studentId: string;
  familyRelation?: string;
  mobile?: string;
  /** Who else is on the number was read. */
  seen?: boolean;
}
/** POST /students/reactivate: who, and the answers asked for before (a class, the relations, new roll numbers). */
export interface ReactivateInput {
  ids: string[];
  placement?: ReactivatePlacement;
  relations?: ReactivateRelation[];
  rollNumbers?: ReactivateRollNumber[];
}
/** The new roll number a returning student comes back with, when their old one is another student's now (Make active). */
export interface ReactivateRollNumber {
  studentId: string;
  rollNumber: number;
}
/** A returning student whose old roll number another student has now (409 ROLL_NUMBER_NEEDED). */
export interface RollNumberNeed {
  studentId: string;
  name: string;
  /** Their old number. */
  rollNumber: number;
  /** "Class 5", "Class 5A". */
  place: string;
  takenBy: string;
  /** The next number in the way that section numbers its students; null past the last. */
  nextRollNumber: number | null;
}
/** What the server says it needs that for (409 RELATION_NEEDED). */
export interface RelationNeed {
  studentId: string;
  name: string;
  parent: string;
  others: string[];
  /** The relation is already recorded (in `others`): only to be told. */
  known?: boolean;
}

export interface AddGuardianInput {
  /** How this child is related to the children the number's parent already has here. */
  familyRelation?: string;
  name: string;
  relation: Relation;
  mobile?: string;
  alternateMobile?: string;
  email?: string;
  occupation?: string;
}

export interface UpdateGuardianInput {
  /** The student whose page is being saved: a change of name or details is then this child's own, not every child's. */
  studentId?: string;
  name?: string;
  mobile?: string;
  alternateMobile?: string | null;
  email?: string | null;
  occupation?: string | null;
}

/** How this school keeps its students' records (GET / PUT /students/settings). */
export interface StudentSettings {
  fields: import("../constants/studentFields").FieldRules;
  /** The school's own fields, beyond the list. */
  customFields: import("../constants/studentFields").CustomFieldDef[];
  exportColumns: ExportColumn[];
  /** The export is still the default layout (nothing saved yet). */
  exportIsDefault: boolean;
  /** The step of Add student each movable detail and each own field is asked in, in order (every one of them is listed). */
  placements: import("../constants/studentFields").Placement[];
  /** Every detail is still in its usual step (nothing moved). */
  placementsAreDefault: boolean;
  /** The steps after Parents, in order: More details and the school's own (always lists More details). */
  steps: import("../constants/studentFields").StepDef[];
  /** Only More details (the school added no step). */
  stepsAreDefault: boolean;
  updatedAt: string | null;
}

export interface ExportColumn {
  /** A field of the list (`ExportColumnKey`) or one of the school's own (`c_...`). */
  key: string;
  heading: string;
}

export interface UpdateStudentSettingsInput {
  fields?: Partial<import("../constants/studentFields").FieldRules>;
  /** The whole list of the school's own fields (one left out is deleted). */
  customFields?: import("../constants/studentFields").CustomFieldDef[];
  /** null = back to the default layout. */
  exportColumns?: ExportColumn[] | null;
  /** The step of Add student each detail is asked in (null = every detail in its usual step). */
  placements?: import("../constants/studentFields").Placement[] | null;
  /** The steps after Parents, in order (null = More details alone). */
  steps?: import("../constants/studentFields").StepDef[] | null;
}

/**
 * The first students of an export (every column's value, by its key) and how many there are in all. A school with no student yet gets
 * one made-up row (`sample`), so the file can be tried: `total` is still 0.
 */
export interface ExportPreview {
  total: number;
  sample?: boolean;
  rows: Record<string, string | number>[];
}

/** One inactive student: who they are, where they were, and who made them inactive, when and why. */
export interface InactiveStudent {
  id: string;
  name: string;
  gender: Gender | null;
  photo?: string | null;
  admissionNumber: string;
  dateOfBirth: string | null;
  className: string | null;
  sectionName: string | null;
  /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
  sectionCount: number;
  /** One with no place in the running year: the last class they studied in, and the year. */
  last?: { className: string; sectionName: string | null; sectionCount: number; year: string } | null;
  rollNumber: number | null;
  /** The active student of the same class who has `rollNumber` now (given by hand while this one is away); null when it is free. */
  rollNumberTakenBy?: string | null;
  parentName: string | null;
  parentMobile: string | null;
  reason: string | null;
  transfer: TransferSchool | null;
  /** What they owed when the school admin let them leave with fees due, and why. */
  dues?: { amount: number; reason: string } | null;
  inactiveAt: string;
  inactiveBy: { name: string; role: string };
}

export interface InactivePage {
  items: InactiveStudent[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** What the server did with the ids it was sent: how many it did, and how many it skipped (not found, or not in the right state). */
export interface StatusResult {
  deactivated?: number;
  reactivated?: number;
  skipped: number;
  /** Active again only: students who came back without their roll number because someone else took it meanwhile. */
  rollNumbersLost?: number;
  /** Active again only: students who have no class in the running year and were left as they are (the screen asks where to put them). */
  needsPlacement?: number;
}

/** The class (and section) of the running year a returning student is put in. */
export interface ReactivatePlacement {
  classId: string;
  sectionId?: string | null;
}

export type PromotionStatus = "draft" | "submitted" | "approved" | "applied" | "cancelled";
/** "pending": the result has not come; they stay in the same class until it is entered. */
export type PromotionOutcome = "promote" | "retain" | "pending" | "leave";

export interface PromotionResult {
  percent: number | null;
  /** The subjects under the pass percent. */
  failed: string[];
  /** A subject has no marks in the exam yet. */
  incomplete: boolean;
  from: "exam" | "manual";
}

/** A class to choose from. */
export interface ClassChoice {
  classId: string;
  className: string;
}

/** A student who is still in last year's class: their result had not come, or nobody had promoted them. */
export interface PendingResult {
  batchId: string;
  studentId: string;
  name: string;
  admissionNumber: string;
  classId: string;
  className: string;
  sectionName: string | null;
  /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
  sectionCount: number;
  /** The class suggested; null when it has to be chosen, or there is none. */
  nextClassName: string | null;
  nextClassId?: string | null;
  /** The class suggested is the one chosen for them on the list that was not approved in time. */
  planned?: boolean;
  /** The classes to choose from: another stream than the one suggested, or, with none suggested, one of them must be chosen. */
  choices?: ClassChoice[];
  /** Why they cannot go on yet (Class 11 has no streams). */
  blocked?: string | null;
  percent: number | null;
  /** The subjects they failed in the exam that was read, and whether one has no marks yet. */
  failed?: string[];
  incomplete?: boolean;
  /** Why they do not go up with the whole class: the result says stay, or the list that was not approved in time said Stay or Leave. */
  held?: "failed" | "stay" | "leave" | null;
}

/** Stays in last year's class this year; it can be taken back while the year runs. */
export type StayedStudent = Pick<PendingResult, "batchId" | "studentId" | "name" | "admissionNumber" | "className" | "failed"> & { percent?: number | null };

/** The promotion once the new year runs: who still waits, who stays, how many went up, and what a late result is read with. */
export interface PendingResults {
  year: { id: string; name: string } | null;
  items: PendingResult[];
  stayed?: StayedStudent[];
  promoted?: number;
  /** Students of this year who have no roll number. */
  withoutRoll?: number;
  /** Last year; null for a school that has no year before this one. */
  fromYear?: { id: string; name: string } | null;
  exams?: { id: string; name: string }[];
  resultExam?: { id: string; name: string } | null;
  passPercent?: number;
  noStayUpTo?: ClassChoice | null;
}

/** A student who went up this year: where from, and where they are now. */
export interface MovedStudent {
  studentId: string;
  name: string;
  admissionNumber: string;
  from: ClassChoice;
  now: { classId: string; className: string; sectionName: string | null; sectionCount: number };
}

/** How results are read: from which exam (null: only the percents typed by hand), what a pass needs, and up to which class nobody is held back (left out: as it was). */
export interface ResultRuleInput {
  examId: string | null;
  passPercent: number;
  noStayUpTo?: string | null;
}

/** The same once the new year runs, with the percents typed on the page (null takes one away): they go before the exam. */
export interface LateResultsInput extends ResultRuleInput {
  percents?: { studentId: string; percent: number | null }[];
}

/** The order roll numbers are given in: A to Z, the girls or the boys first, or by admission number. */
export type RollOrder = "name" | "girls" | "boys" | "admission";

export interface GiveRollNumbersInput {
  /** Left out: the whole school. */
  classId?: string;
  order: RollOrder;
  /** Whoever has a number keeps it. */
  onlyMissing: boolean;
}

export interface PromotionPlace {
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
  sectionCount: number;
}

export interface PromotionEntry {
  studentId: string;
  name: string;
  admissionNumber: string;
  from: PromotionPlace;
  outcome: PromotionOutcome;
  to: PromotionPlace | null;
  result?: PromotionResult | null;
  /** Joined after the list was made, and nobody has said yet what happens to them. */
  newcomer?: boolean;
  /** Marked Leave because theirs was the last class, and the school has a class above it now. */
  couldGoOn?: boolean;
  /** The class chosen for them that was closed since, until somebody decides about them again. */
  closedClass?: string | null;
  /** On a list that is done: what happened to them after the year started ("Promoted to Class 6A"). */
  later?: string | null;
}

/** The classes of the next year with the sections they have: where a student of the list can be put. */
export interface PromotionTarget {
  classId: string;
  className: string;
  /** `added`: made for the next year only. */
  sections: { id: string; name: string; capacity: number | null; added?: boolean }[];
  /** This year's sections that were taken off the next year, by name. */
  removed?: string[];
  /** The class's own seats: they count when it has no sections. */
  capacity?: number | null;
  /** The class its students go to; null when the school has to choose it, or there is none. */
  nextId?: string | null;
  /** The classes to choose from: another stream than the one suggested, or, with none suggested, one of them must be chosen. */
  choices?: ClassChoice[];
  /** How high the class stands, to tell a lower class or one left out; null for a class with a name of its own (neither above nor below). */
  rank?: number | null;
  /** No class above it: a student who passes leaves. */
  last?: boolean;
  /** Why nobody can go on from here yet (Class 11 has no streams). */
  blocked?: string | null;
}

type Person = { name: string; role: string };

/** The list of who goes where when the year ends: made as a draft, sent for approval, approved by the school admin. */
export interface Promotion {
  id: string;
  /** Goes up with every change: sent back with Send for approval and Approve, so only the list that was on the screen is sent or approved. */
  version?: number;
  status: PromotionStatus;
  fromYear: { id: string; name: string };
  toYear: { id: string; name: string };
  summary: { total: number; promote: number; retain: number; pending?: number; leave: number };
  /** The running year's exams, the one the results were read from, and the percent a subject needs. */
  exams?: { id: string; name: string }[];
  resultExam?: { id: string; name: string } | null;
  passPercent?: number;
  /** Up to this class nobody is made to stay by a result; null: the pass percent counts in every class. */
  noStayUpTo?: ClassChoice | null;
  createdBy: Person;
  createdAt: string;
  submitted: { by: Person; at: string } | null;
  decision: { outcome: "approved" | "rejected"; by: Person; at: string; note: string | null } | null;
  appliedAt: string | null;
  entries: PromotionEntry[];
  /** Joined the school after the list was approved: not on it. */
  joined?: { studentId: string; name: string; className: string }[];
  /** Said when the list was approved with students who leave owing fees. */
  dues?: { students: number; reason: string; by: string } | null;
  targets: PromotionTarget[];
}

/** One change to a draft list: what happens to a student and, for a student who goes on, where (a class and section of the next year). */
export interface PromotionChange {
  studentId: string;
  outcome: PromotionOutcome;
  classId?: string;
  sectionId?: string | null;
  /** A percent written by hand; null takes it away. */
  percent?: number | null;
}

/** How the students who go up to a class are put in its sections: the one of the same name, as many in each, or by result. */
export type ShareWay = "same" | "equal" | "marks";

/** A list that is done, or one that was cancelled and can still be opened again. */
export interface PastPromotion {
  id: string;
  status: "applied" | "cancelled";
  fromYear: { id: string; name: string };
  toYear: { id: string; name: string };
  summary: Required<Promotion["summary"]>;
  createdBy: Person;
  /** Null for students nobody had promoted when the year started, and for a cancelled list. */
  approvedBy: Person | null;
  /** When it was carried out, or cancelled. */
  at: string;
}

export interface InactiveQuery {
  q?: string;
  page?: number;
  limit?: number;
}

export type SeatState = "open" | "almost" | "full" | "unlimited";

/** One section of the classes at a glance: its students, its room and how full its seats are (the server's count). */
export interface SectionOverview {
  id: string;
  name: string;
  room: string | null;
  /** Null when the section has no limit. */
  capacity: number | null;
  enrolled: number;
  seatsLeft: number | null;
  state: SeatState;
  percent: number;
  /** The section's class teacher this year; null until one is picked. */
  classTeacher: { id: string; name: string } | null;
}

/** One class at a glance: its department, its students (the sections together), its sections and how full the seats are together. */
export interface ClassOverview {
  id: string;
  name: string;
  departmentId: string | null;
  departmentName: string | null;
  students: number;
  seats: number;
  seatsLeft: number;
  percent: number;
  sections: SectionOverview[];
  /** The class teacher of a class without sections (a split class has one for each section). */
  classTeacher: { id: string; name: string } | null;
}

/** The classes that match the filter, with the totals of those classes and every department (for the dropdown). */
export interface ClassOverviewPage {
  academicYear: { id: string; name: string } | null;
  departments: { id: string; name: string }[];
  summary: { classes: number; sections: number; students: number; seats: number; seatsLeft: number; fullSections: number };
  classes: ClassOverview[];
}

export interface ClassOverviewQuery {
  /** A department's id, or "none". */
  departmentId?: string;
  classId?: string;
  /** Part of a class name. */
  q?: string;
}

/** One kind of admission document of the school's list. */
export interface DocumentKind {
  key: string;
  label: string;
  /** The school asks for it. */
  on: boolean;
  /** The school's own: it can be taken off the list. */
  custom: boolean;
  applies: "all" | "classOne" | "reserved";
}

export interface StudentFileInfo {
  name: string;
  size: number;
  contentType: string;
  uploadedAt: string;
  /** The school's staff, or the parent from the parent app (2026-12-27). */
  uploadedBy?: "school" | "parent";
  /** Until when the person looking may still change or remove it on their own (they gave it, within 15 minutes, 2026-12-30). */
  changeableUntil?: string;
}

/** How complete a student's record is: the documents asked of them and the details of their record. */
export interface StudentProfile {
  photo: boolean;
  /** `back`: the optional back side of the paper (2026-12-08). */
  documents: { key: string; label: string; file: StudentFileInfo | null; back?: StudentFileInfo | null }[];
  details: { key: string; label: string; done: boolean }[];
}
