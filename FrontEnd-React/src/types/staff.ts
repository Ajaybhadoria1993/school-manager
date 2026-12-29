/** The shapes of the Staff (teachers) API (backend/src/main/staff). */
import type { CustomFieldDef } from "../constants/studentFields";
import type { StaffFieldRules } from "../constants/staffFields";
import type { TeacherFieldRules } from "../constants/teacherFields";
import type { ExportColumn } from "./students";

export type TeacherGender = "Male" | "Female" | "Other";
export type EmploymentType = "full_time" | "part_time" | "contract";

/**
 * A teacher's (or staff member's) sign-in (2026-11-26): their email, Pending until they open the invitation emailed to it and choose a
 * password. A login made before that has a username (and maybe an email too). The password is never sent back.
 */
export interface TeacherLogin {
  /** Only an older login has one. */
  username: string | null;
  email: string | null;
  /** Off while the teacher has left. */
  isActive: boolean;
  /** The invitation was sent and not opened yet: no password, cannot sign in. */
  pending: boolean;
}

/** What Give login access does, by the login the person has now: none (give it), Pending (the invitation again), or one that works (a password link). */
export type LoginAction = "give" | "resend" | "reset" | "restart";

/** What the school is told after an invitation (Add teacher / Add staff with login access, Give login access, Resend). */
export interface LoginInvite {
  email: string;
  inviteExpiresAt: string;
  /** False: the email did not go out (send it again). */
  emailSent: boolean;
  /** Only on a development server with no email service: the link itself. */
  devInviteLink?: string;
}

export interface TeacherAddress {
  line1: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
}

/** A class/section and the subjects this teacher has been assigned in an academic year. */
export interface TeacherAssignment {
  academicYear: { id: string; name: string };
  classId: string;
  sectionId: string | null;
  label: string;
  subjectNames: string[];
}

/** A board or branch the person could not be added to, and why (the person is added all the same). */
export interface NotAdded {
  label: string;
  message: string;
}

/** A medium of the school, as a teacher's or a staff member's page lists it. */
export interface TeacherMedium {
  id: string;
  label: string;
  /** The medium whose page this is. */
  here: boolean;
  teaches: boolean;
}

/** Another board or branch a person works on, in the question asked when they leave; `mayLeave`: the one asking may take them off it. */
export interface WorksAlso {
  id: string;
  label: string;
  mayLeave: boolean;
}

export interface Teacher {
  /** Only in the answer to adding them. */
  notAdded?: NotAdded[];
  /** Their photo as a `data:` address, when the list was asked with photos and one is saved. */
  photo?: string | null;
  id: string;
  name: string;
  mobile: string | null;
  email: string | null;
  employeeCode: string | null;
  subjectIds: string[];
  maxPeriodsPerDay: number | null;
  maxPeriodsPerWeek: number | null;
  /** 1 = Monday ... 7 = Sunday. */
  offDays: number[];
  isActive: boolean;
  /** Also on the Staff list (the answer for one teacher says): switched off and on by that list's rule. */
  onStaff?: boolean;
  /** One of the people who run the school: the main admin alone switches them off or on. */
  runsSchool?: boolean;
  /** A staff member who was stopped from teaching: not "left", and brought back from the Staff page alone. */
  stoppedTeaching?: boolean;
  load: { sections: number; periodsAllotted: number };
  gender: TeacherGender | null;
  /** "1988-07-14". */
  dateOfBirth: string | null;
  address: TeacherAddress;
  designation: string | null;
  qualification: string | null;
  experienceYears: number | null;
  joiningDate: string | null;
  employmentType: EmploymentType | null;
  /** The answers to the school's own fields, by their `c_` key (a field the school no longer has is not shown). */
  custom: Record<string, string | number | boolean>;
  /** null: no login yet. */
  login: TeacherLogin | null;
  /** The units they are the class teacher of, this year and the next ("Class 5 - A"). */
  classTeacherOf: string[];
  /** The actual class and subject assignments, used by the Teacher list and detail page. */
  assignments: TeacherAssignment[];
  /** Only in the answer that sent an invitation. */
  invite?: LoginInvite;
}

export interface LoginAccount {
  username: string;
  password: string;
}

/** `GET /staff/teachers/summary`: the numbers on top of the Teacher page (withoutClasses: no subject of a class and no class to look after). */
export interface TeacherSummary {
  teaching: number;
  classTeachers: number;
  withoutClasses: number;
  left: number;
}

export interface TeacherInput {
  /** Add only: the other boards / branches the person works in too (the school admin's choice; needs login access). */
  mediumIds?: string[];
  name?: string;
  mobile?: string | null;
  email?: string | null;
  employeeCode?: string | null;
  subjectIds?: string[];
  maxPeriodsPerDay?: number | null;
  maxPeriodsPerWeek?: number | null;
  offDays?: number[];
  isActive?: boolean;
  /** Only with `isActive: false`: the other boards / branches they leave with it. */
  alsoLeave?: string[];
  gender?: TeacherGender | null;
  dateOfBirth?: string | null;
  address?: Partial<TeacherAddress>;
  designation?: string | null;
  qualification?: string | null;
  experienceYears?: number | null;
  joiningDate?: string | null;
  employmentType?: EmploymentType | null;
  /** Answers to the school's own fields by key (a change: null clears one). */
  custom?: Record<string, string | number | boolean | null>;
  /** Gives the teacher login access in the same step (Add teacher only): `email` is then needed, and the invitation goes to it. */
  giveLogin?: boolean;
}

/** What the teacher list can be asked; the server applies every filter. */
export interface TeacherQuery {
  status: "active" | "inactive" | "all";
  /** Name, mobile number, employee code, email or (an older login's) username. */
  search?: string;
  /** Can teach this subject. */
  subjectId?: string;
  designation?: string;
  employmentType?: EmploymentType;
  gender?: TeacherGender;
  /** with = a login that works, pending = invitation not opened, closed = switched off, without = none. */
  login?: "with" | "without" | "pending" | "closed";
  /** Teaches a subject of this class, or is the class teacher of one of its units. */
  classId?: string;
  classTeacher?: "yes" | "no";
  /** "1": each teacher with their photo (the All Teachers page). */
  photos?: "1";
}

/** A section (or a class without sections) as a teacher's page lists it. */
export interface TeacherUnit {
  classId: string;
  sectionId: string | null;
  /** "Class 5 - A", or "Class 1" for a class without sections. */
  label: string;
  academicYear: { id: string; name: string };
}

/** A subject of a class that a teacher teaches. */
export interface TeacherTeaching extends TeacherUnit {
  subjectId: string;
  subjectName: string;
  periodsPerWeek: number;
  /** How many of those periods a lesson of the class's timetable has been placed in (the others are in nobody's week yet). */
  placedPeriods: number;
}

/** `GET /staff/teachers/:id/classes`: what the teacher has been given this year (and the next). */
export interface TeacherClasses {
  classTeacherOf: TeacherUnit[];
  subjects: TeacherTeaching[];
  /** Periods in some weeks of a class whose subject is another teacher's (2026-12-26); missing from an older server. */
  periodsOnly?: (TeacherUnit & { subjectId: string; subjectName: string; weeks: number[]; periods: number; mainTeacher: string | null })[];
}

/** `PUT /staff/class-teachers`: the class teacher of a section (or of a class without sections); null takes it away. */
export interface ClassTeacherInput {
  classId: string;
  sectionId: string | null;
  teacherId: string | null;
  /** The teacher also leaves every other class they are the class teacher of in the same year (a class's page: "make them the class teacher here"). */
  releaseOthers?: boolean;
}

export interface ClassTeacherAnswer {
  classId: string;
  sectionId: string | null;
  label: string;
  teacher: { id: string; name: string } | null;
  /** Only with `releaseOthers`: the classes the teacher left ("Class 5 - A"). */
  released?: string[];
}

/** `PUT /subjects/allotments/teacher`: the teacher of one subject of a unit; a subject it does not study yet needs its periods a week. */
export interface AssignTeacherInput {
  classId: string;
  sectionId: string | null;
  subjectId: string;
  teacherId: string | null;
  periodsPerWeek?: number;
}

/**
 * `PUT /subjects/allotments/teachers`: what a class's Save button sends, in one request, all or nothing: the class teacher (left out = as
 * it is, null = none) and, for the subjects named, the main teacher and the backups in order (priority 2, 3...).
 */
export interface SaveUnitTeachersInput {
  classId: string;
  sectionId: string | null;
  classTeacherId?: string | null;
  subjects: { subjectId: string; teacherId: string | null; backupTeacherIds: string[] }[];
}

/** One row of a bulk upload of teachers, as the screen sends it (`POST /staff/teachers/import`, up to 10 rows a request). */
export interface TeacherImportRowInput {
  /** The row's number in the file. */
  row: number;
  /** The boxes of Add teacher the file gave (an empty box is left out); the subjects are not part of it. A row makes no login. */
  teacher: TeacherInput;
  /** The subjects the teacher can teach, in words: a name the school has is that subject, any other is added. */
  subjectNames: string[];
}

export interface TeacherImportRowResult {
  row: number;
  ok: boolean;
  /** TEACHER_MOBILE_EXISTS (already in the school), TEACHER_CODE_EXISTS, TEACHER_EMAIL_EXISTS...; none for a row whose boxes are wrong. */
  code?: string;
  /** By box ("name", "mobile", "address.pincode"...; "" for the row as a whole). */
  errors: { path: string; message: string }[];
  teacher?: { id: string; name: string };
}

export interface TeacherImportResult {
  results: TeacherImportRowResult[];
  ok: number;
  failed: number;
}

/**
 * How the school keeps its teachers' details (`GET` / `PUT /staff/teachers/settings`): what Add teacher needs of each usual detail, its own
 * fields, and the columns of its Excel (in order, under its headings).
 */
export interface TeacherSettings {
  fields: TeacherFieldRules;
  customFields: CustomFieldDef[];
  exportColumns: ExportColumn[];
  /** The Excel is still the usual layout (nothing of the school's own saved). */
  exportIsDefault: boolean;
}

/** What `PUT /staff/teachers/settings` takes: any of the three (the usual details not sent stay as they are; null columns = the usual layout). */
/** Staff > Manage fields: what Add staff asks of each usual detail, and the school's own fields. */
export interface StaffSettings {
  fields: StaffFieldRules;
  customFields: CustomFieldDef[];
}

export interface UpdateStaffSettingsInput {
  fields?: Partial<StaffFieldRules>;
  /** The whole list: a field left out is deleted. */
  customFields?: CustomFieldDef[];
}

export interface UpdateTeacherSettingsInput {
  fields?: Partial<TeacherFieldRules>;
  /** The whole list of the school's own fields (one left out is deleted). */
  customFields?: CustomFieldDef[];
  exportColumns?: ExportColumn[] | null;
}

/**
 * A person who works for the school without teaching (`/staff/members`): active or inactive (a login closes while they are inactive). The
 * login is given with login access (their email, an invitation). *invited* is only a person added before 2026-11-08 who has no login.
 */
export type StaffMemberStatus = "invited" | "active" | "inactive";

export interface StaffMember {
  /** Only in the answer to adding them. */
  notAdded?: NotAdded[];
  /** Their photo as a `data:` address, when the list was asked with photos and one is saved. */
  photo?: string | null;
  id: string;
  name: string;
  /** The kind of staff (the key of constants/staffMembers.ts), not a login role: "other" is a role the school wrote. */
  role: string;
  /** The role's name: for Other, the one the school wrote. */
  roleLabel: string;
  roleOther: string | null;
  /** Also teaches. `isTeacher`: they have accepted and are a Teacher of the school now (the switch is locked then). */
  alsoTeacher: boolean;
  isTeacher: boolean;
  subjectIds: string[];
  /** Their login when they have one (then it cannot be emptied); otherwise only a contact. */
  email: string | null;
  mobile: string | null;
  gender: TeacherGender | null;
  dateOfBirth: string | null;
  address: TeacherAddress;
  designation: string | null;
  employeeCode: string | null;
  joiningDate: string | null;
  status: StaffMemberStatus;
  /** Their number when more than one holds their post ("Director 2 of 3"). */
  postNumber?: { n: number; of: number } | null;
  /** What a Chairman, Director, Principal or Vice principal may do, as chosen; null when nobody chose (and for everyone else). */
  access?: StaffAccess | null;
  /** Their login (the email, Pending until the invitation is opened); null: no login. */
  login: TeacherLogin | null;
  /** Only in the answer that sent an invitation. */
  invite?: LoginInvite;
  /** The answers to the school's own fields, by their `c_` key. */
  custom?: Record<string, string | number | boolean>;
}

/** Everything, or the boxes left ticked. */
export type StaffAccess = ({ full: true } | { full: false; permissions: string[] }) & {
  /** The school's subscription, asked by itself (never part of "full"). */
  subscription?: boolean;
};

/** `GET /staff/members/leader-options`: what the person signed in may add of the people who run the school, and the boxes they may give. */
export interface LeaderOptions {
  /** `above`: a post above the main admin's own (the form asks before adding one). */
  roles: { key: string; label: string; above?: boolean }[];
  /** The main admin's own post; null for anyone else. */
  adminPost?: string | null;
  groups: { key: string; label: string; items: { key: string; label: string }[] }[];
  /** They may give full access (they have it themselves). */
  full: boolean;
  /** They have the subscription themselves, so they may give it. */
  subscription?: boolean;
  /** What a Vice principal nobody chose for may do now. */
  vicePrincipal: string[];
}

export interface StaffMemberInput {
  /** For a Chairman, Director, Principal or Vice principal: what they may do. */
  access?: StaffAccess;
  /** Add only: the other boards / branches the person works in too (the school admin's choice; needs login access). */
  mediumIds?: string[];
  name: string;
  role: string;
  roleOther?: string | null;
  alsoTeacher?: boolean;
  subjectIds?: string[];
  email?: string | null;
  /** Login access (Add staff only): `email` is then needed, and the invitation goes to it. */
  giveLogin?: boolean;
  mobile?: string | null;
  gender?: TeacherGender | null;
  dateOfBirth?: string | null;
  address?: Partial<TeacherAddress>;
  designation?: string | null;
  employeeCode?: string | null;
  joiningDate?: string | null;
  /** Answers to the school's own fields; null clears one. */
  custom?: Record<string, string | number | boolean | null>;
}

export interface StaffMemberQuery {
  status: StaffMemberStatus | "all";
  role?: string;
  search?: string;
  /** "1": each person with their photo (the Staff page). */
  photos?: "1";
}

export interface StaffMemberList {
  items: StaffMember[];
  counts: Record<StaffMemberStatus, number>;
  /** Of the people who are here (never an inactive one), whatever the filters are. */
  summary: { alsoTeach: number; withoutLogin: number };
}
