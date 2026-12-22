import { isPersonName, nameLettersMessage } from "./personName";
import type { LeaderOptions, StaffAccess, StaffMember, StaffMemberInput, TeacherGender } from "../types";
import { MAX_ROLE_OTHER } from "../constants/staffMembers";
import { STATES } from "../constants/schoolOptions";
import type { StaffDetailKey, StaffFieldRules } from "../constants/staffFields";
import { TEACHER_LIMITS } from "../constants/teachers";
import { ageOn, todayInIndia } from "./students";
import { MESSAGES, nationalNumber } from "./teachers";
import { isEmail, isIndianMobile } from "./validators";

/**
 * The boxes of Add staff and Change staff and the rules they follow (the server says the same and has the last word). The role and the
 * name are needed (and a name for the role Other); the email too when "Give login access" is ticked (Add staff, 2026-11-26: the email is
 * the login and gets the invitation; the school makes no username or password); everything else may be left empty, but what is filled
 * must be right.
 */
export interface StaffFormValues {
  name: string;
  role: string;
  /** The role's name, for Other. */
  roleOther: string;
  /** Also a teacher, and the subjects they teach. */
  alsoTeacher: boolean;
  subjectIds: string[];
  email: string;
  /** Give login access (Add staff only): the email is their login, with an invitation to choose a password. */
  giveLogin: boolean;
  mobile: string;
  gender: TeacherGender | "";
  dateOfBirth: string;
  designation: string;
  employeeCode: string;
  joiningDate: string;
  addressLine1: string;
  city: string;
  state: string;
  pincode: string;
  /** The boxes ticked for one of the people who run the school; null: not touched (what they have, or everything for someone new). */
  access: string[] | null;
  /** The Subscription tick; null: not touched (what they have, or off for someone new). */
  subscription: boolean | null;
}
export type StaffFormKey = keyof StaffFormValues;
export type StaffProblems = Partial<Record<StaffFormKey, string>>;
/** The id of a box of the staff form (the page focuses the first wrong one by it, a test finds its message by it). */
export const staffFieldId = (key: StaffFormKey) => `staff-${key}`;

/**
 * The key of a role the school named (the server's namedRoleKey, 2026-11-26): "other:" and the name in lower case, spaces made one, so "Sports
 * Coach" and " sports  coach " are one role.
 */
export const namedRoleKey = (name: string) => `other:${name.trim().replace(/\s+/g, " ").toLowerCase()}`;

export const emptyStaffForm = (): StaffFormValues => ({
  name: "",
  role: "",
  roleOther: "",
  alsoTeacher: false,
  subjectIds: [],
  email: "",
  // Ticked as Add staff opens (2026-11-29): most people are given a login; the school unticks it for one who is not.
  giveLogin: true,
  mobile: "",
  gender: "",
  dateOfBirth: "",
  designation: "",
  employeeCode: "",
  joiningDate: "",
  addressLine1: "",
  city: "",
  state: "",
  pincode: "",
  access: null,
  subscription: null,
});

const isRealDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value && Number(value.slice(0, 4)) >= 1900;
const daysFromNow = (days: number) => new Date(new Date(`${todayInIndia()}T00:00:00.000Z`).getTime() + days * 86400000).toISOString().slice(0, 10);

/** The box of each usual detail the school decides about, and what is said when a mandatory one is empty (the server's words). */
const DETAIL_BOXES: Record<StaffDetailKey, [StaffFormKey, string]> = {
  mobile: ["mobile", "Enter the mobile number"],
  gender: ["gender", "Choose the gender"],
  dateOfBirth: ["dateOfBirth", "Enter the date of birth"],
  email: ["email", "Enter the email"],
  address: ["addressLine1", "Enter the house and street"],
  city: ["city", "Enter the city or village"],
  state: ["state", "Choose the state"],
  pincode: ["pincode", "Enter the PIN code"],
  designation: ["designation", "Enter the designation"],
  employeeCode: ["employeeCode", "Enter the employee code"],
  joiningDate: ["joiningDate", "Enter the joining date"],
};

/**
 * What is wrong with the form, by box, in the server's words. `editing`: login access is not asked (the Staff list gives it). `rules`: what
 * the school asks (Staff > Manage fields): a mandatory detail left empty is said.
 */
export function staffProblems(v: StaffFormValues, options: { editing?: boolean; rules?: StaffFieldRules } = {}): StaffProblems {
  const problems: StaffProblems = {};
  if (v.name.trim() === "") problems.name = "Enter the name";
  else if (!isPersonName(v.name)) problems.name = nameLettersMessage("name");
  if (v.role === "") problems.role = "Choose the role";
  if (v.role === "other") {
    const written = v.roleOther.trim().replace(/\s+/g, " ");
    if (written === "") problems.roleOther = "Enter the role's name";
    else if (written.length > MAX_ROLE_OTHER) problems.roleOther = `Keep the role's name under ${MAX_ROLE_OTHER} characters`;
  }
  for (const [key, [box, message]] of Object.entries(DETAIL_BOXES)) {
    if (options.rules?.[key as StaffDetailKey] === "required" && String(v[box] ?? "").trim() === "") problems[box] = message;
  }
  if (v.email.trim() !== "" && (!isEmail(v.email) || v.email.trim().length > 254)) problems.email = "Enter a valid email address";
  if (!options.editing && v.giveLogin && v.email.trim() === "") problems.email = MESSAGES.loginEmail;
  if (v.mobile.trim() !== "" && !isIndianMobile(nationalNumber(v.mobile))) problems.mobile = "Enter a 10-digit mobile number starting with 6, 7, 8 or 9";
  if (v.dateOfBirth !== "") {
    if (!isRealDay(v.dateOfBirth)) problems.dateOfBirth = "Choose a valid date of birth";
    else {
      const age = ageOn(v.dateOfBirth, todayInIndia());
      if (age < TEACHER_LIMITS.minAge || age > TEACHER_LIMITS.maxAge) problems.dateOfBirth = `A staff member must be ${TEACHER_LIMITS.minAge} to ${TEACHER_LIMITS.maxAge} years old`;
    }
  }
  if (v.joiningDate !== "") {
    if (!isRealDay(v.joiningDate)) problems.joiningDate = "Choose a valid joining date";
    else if (v.joiningDate > daysFromNow(TEACHER_LIMITS.daysBeforeJoining)) problems.joiningDate = "The joining date cannot be more than a year ahead";
  }
  if (v.employeeCode.trim() !== "" && !new RegExp(`^[A-Za-z0-9-]{1,${TEACHER_LIMITS.employeeCode}}$`).test(v.employeeCode.trim())) {
    problems.employeeCode = `The employee code is letters, digits and - only, up to ${TEACHER_LIMITS.employeeCode}`;
  }
  if (v.state !== "" && !(STATES as readonly string[]).includes(v.state)) problems.state = "Choose the state";
  if (v.pincode.trim() !== "" && !/^\d{6}$/.test(v.pincode.trim())) problems.pincode = "PIN code is 6 digits";
  return problems;
}

const orNull = (text: string) => (text.trim() === "" ? null : text.trim());

/** What is sent: an empty box is null (the server clears it); login access only when the person is added (the Staff list gives it after). */
export function toStaffInput(v: StaffFormValues, options: { editing?: boolean } = {}): StaffMemberInput {
  return {
    name: v.name.trim(),
    role: v.role,
    // The role's name only for Other; the subjects only for someone who also teaches.
    roleOther: v.role === "other" ? orNull(v.roleOther.replace(/\s+/g, " ")) : null,
    alsoTeacher: v.alsoTeacher,
    subjectIds: v.alsoTeacher ? v.subjectIds : [],
    email: orNull(v.email.toLowerCase()),
    ...(!options.editing && v.giveLogin ? { giveLogin: true } : {}),
    mobile: v.mobile.trim() === "" ? null : nationalNumber(v.mobile),
    gender: v.gender === "" ? null : v.gender,
    dateOfBirth: orNull(v.dateOfBirth),
    designation: orNull(v.designation),
    employeeCode: orNull(v.employeeCode),
    joiningDate: orNull(v.joiningDate),
    address: { line1: orNull(v.addressLine1), city: orNull(v.city), state: orNull(v.state), pincode: orNull(v.pincode) },
  };
}

export const formFromStaff = (m: StaffMember): StaffFormValues => ({
  name: m.name,
  role: m.role,
  roleOther: m.roleOther ?? "",
  alsoTeacher: m.alsoTeacher,
  subjectIds: m.subjectIds,
  email: m.email ?? "",
  giveLogin: false,
  mobile: m.mobile ?? "",
  gender: m.gender ?? "",
  dateOfBirth: m.dateOfBirth ?? "",
  designation: m.designation ?? "",
  employeeCode: m.employeeCode ?? "",
  joiningDate: m.joiningDate ?? "",
  addressLine1: m.address.line1 ?? "",
  city: m.address.city ?? "",
  state: m.address.state ?? "",
  pincode: m.address.pincode ?? "",
  access: null,
  subscription: null,
});

/** The box a server message points at (`details[].path`). */
export function staffKeyOfPath(path: string): StaffFormKey | null {
  const named: Record<string, StaffFormKey> = { "address.line1": "addressLine1", "address.city": "city", "address.state": "state", "address.pincode": "pincode" };
  if (named[path]) return named[path];
  return path in emptyStaffForm() ? (path as StaffFormKey) : null;
}

const allKeys = (options: LeaderOptions) => options.groups.flatMap((g) => g.items.map((i) => i.key));

/**
 * The boxes ticked for one of the people who run the school: what was ticked here; else what the person has (`saved`, while their role is
 * the same one); else everything that can be given.
 */
export function tickedAccess(v: StaffFormValues, options: LeaderOptions, saved?: Pick<StaffMember, "role" | "access">): string[] {
  if (v.access !== null) return v.access;
  if (saved && saved.role === v.role) {
    if (saved.access?.full === false) return saved.access.permissions;
    if (!saved.access && saved.role === "vice_principal") return options.vicePrincipal;
  }
  return allKeys(options);
}

/** Whether the Subscription tick is on: what was ticked here, else what the person has. */
export const tickedSubscription = (v: StaffFormValues, saved?: Pick<StaffMember, "access">): boolean => v.subscription ?? saved?.access?.subscription === true;

/**
 * The access to send, or nothing: for a role the person signed in may give; when a person is added, when their boxes were touched, or when
 * they get this role now. Everything ticked by someone who has everything is full access.
 */
export function accessToSend(v: StaffFormValues, options: LeaderOptions | undefined, saved?: Pick<StaffMember, "role" | "access">): { access?: StaffAccess } {
  if (!options?.roles.some((r) => r.key === v.role)) return {};
  if (saved && v.access === null && v.subscription === null && saved.role === v.role) return {};
  const ticked = new Set(tickedAccess(v, options, saved));
  const all = allKeys(options);
  // Said only by someone who has it, and only when it is on or was touched.
  const on = tickedSubscription(v, saved);
  const plan = options.subscription && (on || v.subscription !== null) ? { subscription: on } : {};
  if (options.full && all.every((k) => ticked.has(k))) return { access: { full: true, ...plan } };
  return { access: { full: false, permissions: all.filter((k) => ticked.has(k)), ...plan } };
}
