import { isPersonName, nameLettersMessage } from "./personName";
import { DEFAULT_TEACHER_RULES, type TeacherDetailKey, type TeacherFieldRules } from "../constants/teacherFields";
import { TEACHER_LIMITS } from "../constants/teachers";
import type { EmploymentType, Teacher, TeacherGender, TeacherInput } from "../types";
import { ageOn, todayInIndia } from "./students";
import { isEmail, isIndianMobile } from "./validators";

/**
 * The boxes of Add teacher and Change teacher, and the rules they follow. The server has the last word and says the same things;
 * these are the same words so a box is marked before anything is sent.
 */

export type TeacherStepKey = "personal" | "job" | "teaching";

/**
 * The steps of Add teacher. There is no Login step since 2026-11-26: the school ticks "Give login access" next to the email in the first
 * step (the email is then needed), and the teacher gets an invitation to choose their own password. The school makes no username or password.
 */
export const TEACHER_STEPS: { key: TeacherStepKey; label: string }[] = [
  { key: "personal", label: "Personal info" },
  { key: "job", label: "Job details" },
  { key: "teaching", label: "Teaching" },
];

/** Every box of the form, flat. A box the server points at by a path (`address.pincode`) is found by `formKeyOfPath`. */
export interface TeacherFormValues {
  name: string;
  gender: TeacherGender | "";
  dateOfBirth: string;
  mobile: string;
  email: string;
  addressLine1: string;
  city: string;
  state: string;
  pincode: string;
  employeeCode: string;
  designation: string;
  qualification: string;
  experienceYears: string;
  joiningDate: string;
  employmentType: EmploymentType | "";
  subjectIds: string[];
  maxPeriodsPerDay: string;
  maxPeriodsPerWeek: string;
  offDays: number[];
  /** Add teacher: give the teacher a login (their email), with an invitation to choose a password. */
  giveLogin: boolean;
}
export type TeacherFormKey = keyof TeacherFormValues;
export type TeacherProblems = Partial<Record<TeacherFormKey, string>>;

export const emptyTeacherForm = (): TeacherFormValues => ({
  name: "",
  gender: "",
  dateOfBirth: "",
  mobile: "",
  email: "",
  addressLine1: "",
  city: "",
  state: "",
  pincode: "",
  employeeCode: "",
  designation: "",
  qualification: "",
  experienceYears: "",
  joiningDate: "",
  employmentType: "",
  subjectIds: [],
  maxPeriodsPerDay: "",
  maxPeriodsPerWeek: "",
  offDays: [],
  // Ticked as Add teacher opens (2026-11-29): most teachers are given a login; the school unticks it for one who is not.
  giveLogin: true,
});

const STEP_OF: Record<TeacherFormKey, TeacherStepKey> = {
  name: "personal",
  gender: "personal",
  dateOfBirth: "personal",
  mobile: "personal",
  email: "personal",
  addressLine1: "personal",
  city: "personal",
  state: "personal",
  pincode: "personal",
  employeeCode: "job",
  designation: "job",
  qualification: "job",
  experienceYears: "job",
  joiningDate: "job",
  employmentType: "job",
  subjectIds: "teaching",
  maxPeriodsPerDay: "teaching",
  maxPeriodsPerWeek: "teaching",
  offDays: "teaching",
  giveLogin: "personal",
};
const ORDER = Object.keys(STEP_OF) as TeacherFormKey[];

export const stepOfKey = (key: TeacherFormKey): TeacherStepKey => STEP_OF[key];

/** The boxes with something wrong on this step, in the order they are on the page. */
export const problemKeysOf = (problems: TeacherProblems, step: TeacherStepKey): TeacherFormKey[] => ORDER.filter((key) => STEP_OF[key] === step && problems[key] !== undefined);

/** The box a server message points at (`details[].path`), or null when it is none of this form's. */
export function formKeyOfPath(path: string): TeacherFormKey | null {
  const head = path.split(".")[0];
  const named: Record<string, TeacherFormKey> = {
    "address.line1": "addressLine1",
    "address.city": "city",
    "address.state": "state",
    "address.pincode": "pincode",
  };
  if (named[path]) return named[path];
  return head in STEP_OF ? (head as TeacherFormKey) : null;
}

// ---- The words (the server's, so a box says the same before and after it is sent) ----------------------------------------------------

export const MESSAGES = {
  name: "Enter the teacher's name",
  gender: "Choose the gender",
  mobile: "Enter a 10-digit mobile number starting with 6, 7, 8 or 9",
  email: "Enter a valid email address",
  dateOfBirth: `A teacher must be ${TEACHER_LIMITS.minAge} to ${TEACHER_LIMITS.maxAge} years old`,
  dateInvalid: (what: string) => `Choose a valid ${what}`,
  joiningDate: "The joining date cannot be more than a year ahead",
  pincode: "PIN code is 6 digits",
  experienceYears: `Experience is 0 to ${TEACHER_LIMITS.maxExperience} whole years`,
  maxPeriodsPerDay: `A teacher can take 1 to ${TEACHER_LIMITS.maxPeriodsPerDay} periods a day`,
  maxPeriodsPerWeek: `A teacher can take 1 to ${TEACHER_LIMITS.maxPeriodsPerWeek} periods a week`,
  /** The server's words when login access is ticked and the email is empty. */
  loginEmail: "Enter the email: the login invitation is sent to it",
} as const;


/** The box each usual detail the school decides about is, and what is said when a needed one is empty (the server's words). */
export const FORM_KEY_OF_DETAIL: Record<TeacherDetailKey, TeacherFormKey> = {
  dateOfBirth: "dateOfBirth",
  email: "email",
  address: "addressLine1",
  city: "city",
  state: "state",
  pincode: "pincode",
  employeeCode: "employeeCode",
  designation: "designation",
  qualification: "qualification",
  experienceYears: "experienceYears",
  joiningDate: "joiningDate",
  employmentType: "employmentType",
  subjects: "subjectIds",
};
export const NEEDED_MESSAGES: Record<TeacherDetailKey, string> = {
  dateOfBirth: "Enter the date of birth",
  email: "Enter the email",
  address: "Enter the house and street",
  city: "Enter the city or village",
  state: "Choose the state",
  pincode: "Enter the PIN code",
  employeeCode: "Enter the employee code",
  designation: "Enter the designation",
  qualification: "Enter the qualification",
  experienceYears: "Enter the years of experience",
  joiningDate: "Enter the joining date",
  employmentType: "Choose the employment type",
  subjects: "Choose at least one subject",
};

/** Whether the school asks any of the Job details (a card with no box is not shown, and its step is left out of Add teacher). */
export const jobAsked = (rules: TeacherFieldRules) =>
  (["employeeCode", "designation", "qualification", "employmentType", "joiningDate", "experienceYears"] as const).some((k) => rules[k] !== "hidden");

/** The 10 digits of a number typed with a +91, a 0 or spaces. */
export function nationalNumber(value: string): string {
  let digits = value.replace(/[\s\-().]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (/^91\d{10}$/.test(digits)) digits = digits.slice(2);
  else if (/^0\d{10}$/.test(digits)) digits = digits.slice(1);
  return digits;
}

const isRealDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && date.getUTCFullYear() >= 1900;
};

const daysFromNow = (days: number) => new Date(new Date(`${todayInIndia()}T00:00:00.000Z`).getTime() + days * 86400000).toISOString().slice(0, 10);

/**
 * What is wrong with the form. `login`: the teacher is being added (Add teacher), so the mobile number and the gender are needed, and the email
 * when "Give login access" is ticked; for a teacher who is only changed, the name is all that is needed (the older teachers were added with
 * nothing else).
 * `requireGender: false` (the change form) leaves the gender optional: an older teacher who was given a login later has none.
 * `rules`: what the school needs of the usual details (Teacher > Manage fields): a needed one must be answered, and a detail the school does
 * not ask is not looked at (its box is not on the form, so a wrong old value in it must not stop a save).
 */
export function teacherProblems(v: TeacherFormValues, options: { login: boolean; requireGender?: boolean; rules?: TeacherFieldRules }): TeacherProblems {
  const problems: TeacherProblems = {};
  const rules = options.rules ?? DEFAULT_TEACHER_RULES;
  const shown = (detail: TeacherDetailKey) => rules[detail] !== "hidden";
  if (v.name.trim() === "") problems.name = MESSAGES.name;
  else if (!isPersonName(v.name)) problems.name = nameLettersMessage("teacher's name");
  if (options.login) {
    if (v.gender === "" && options.requireGender !== false) problems.gender = MESSAGES.gender;
    if (!isIndianMobile(nationalNumber(v.mobile))) problems.mobile = MESSAGES.mobile;
  } else if (v.mobile.trim() !== "" && !isIndianMobile(nationalNumber(v.mobile))) {
    problems.mobile = MESSAGES.mobile;
  }
  // Login access shows the email box whatever the school's fields say: the invitation goes to it.
  const loginEmail = options.login && v.giveLogin;
  if ((shown("email") || loginEmail) && v.email.trim() !== "" && (!isEmail(v.email) || v.email.trim().length > 254)) problems.email = MESSAGES.email;
  if (loginEmail && v.email.trim() === "") problems.email = MESSAGES.loginEmail;
  if (shown("dateOfBirth") && v.dateOfBirth !== "") {
    if (!isRealDay(v.dateOfBirth)) problems.dateOfBirth = MESSAGES.dateInvalid("date of birth");
    else {
      const age = ageOn(v.dateOfBirth, todayInIndia());
      if (age < TEACHER_LIMITS.minAge || age > TEACHER_LIMITS.maxAge) problems.dateOfBirth = MESSAGES.dateOfBirth;
    }
  }
  if (shown("joiningDate") && v.joiningDate !== "") {
    if (!isRealDay(v.joiningDate)) problems.joiningDate = MESSAGES.dateInvalid("joining date");
    else if (v.joiningDate > daysFromNow(TEACHER_LIMITS.daysBeforeJoining)) problems.joiningDate = MESSAGES.joiningDate;
  }
  if (shown("pincode") && v.pincode.trim() !== "" && !/^\d{6}$/.test(v.pincode.trim())) problems.pincode = MESSAGES.pincode;
  if (shown("experienceYears") && v.experienceYears.trim() !== "") {
    const years = Number(v.experienceYears);
    if (!Number.isInteger(years) || years < 0 || years > TEACHER_LIMITS.maxExperience) problems.experienceYears = MESSAGES.experienceYears;
  }
  for (const [key, max] of [["maxPeriodsPerDay", TEACHER_LIMITS.maxPeriodsPerDay], ["maxPeriodsPerWeek", TEACHER_LIMITS.maxPeriodsPerWeek]] as const) {
    if (v[key].trim() === "") continue;
    const count = Number(v[key]);
    if (!Number.isInteger(count) || count < 1 || count > max) problems[key] = MESSAGES[key];
  }
  // What the school needs: a needed detail must be answered (a wrong answer already said what is wrong).
  for (const [detail, mode] of Object.entries(rules) as [TeacherDetailKey, TeacherFieldRules[TeacherDetailKey]][]) {
    if (mode !== "required") continue;
    const key = FORM_KEY_OF_DETAIL[detail];
    const given = key === "subjectIds" ? v.subjectIds.length > 0 : String(v[key]).trim() !== "";
    if (!given && problems[key] === undefined) problems[key] = NEEDED_MESSAGES[detail];
  }
  return problems;
}

// ---- Between the form and the server -----------------------------------------------------------------------------------------------

const orNull = (text: string) => (text.trim() === "" ? null : text.trim());

/** What is sent: an empty box is `null` (the server clears it), numbers are numbers; login access only from Add teacher. */
export function toTeacherInput(v: TeacherFormValues, options: { login: boolean }): TeacherInput {
  const body: TeacherInput = {
    name: v.name.trim(),
    gender: v.gender === "" ? null : v.gender,
    dateOfBirth: orNull(v.dateOfBirth),
    mobile: v.mobile.trim() === "" ? null : nationalNumber(v.mobile),
    email: orNull(v.email),
    address: { line1: orNull(v.addressLine1), city: orNull(v.city), state: orNull(v.state), pincode: orNull(v.pincode) },
    employeeCode: orNull(v.employeeCode),
    designation: orNull(v.designation),
    qualification: orNull(v.qualification),
    experienceYears: v.experienceYears.trim() === "" ? null : Number(v.experienceYears),
    joiningDate: orNull(v.joiningDate),
    employmentType: v.employmentType === "" ? null : v.employmentType,
    subjectIds: v.subjectIds,
    maxPeriodsPerDay: v.maxPeriodsPerDay.trim() === "" ? null : Number(v.maxPeriodsPerDay),
    maxPeriodsPerWeek: v.maxPeriodsPerWeek.trim() === "" ? null : Number(v.maxPeriodsPerWeek),
    offDays: v.offDays,
  };
  if (options.login && v.giveLogin) body.giveLogin = true;
  return body;
}

/** A teacher the school has, as the boxes of the change form (no box is ever undefined). */
export const formFromTeacher = (t: Teacher): TeacherFormValues => ({
  ...emptyTeacherForm(),
  name: t.name,
  gender: t.gender ?? "",
  dateOfBirth: t.dateOfBirth ?? "",
  mobile: t.mobile ?? "",
  email: t.email ?? "",
  addressLine1: t.address?.line1 ?? "",
  city: t.address?.city ?? "",
  state: t.address?.state ?? "",
  pincode: t.address?.pincode ?? "",
  employeeCode: t.employeeCode ?? "",
  designation: t.designation ?? "",
  qualification: t.qualification ?? "",
  experienceYears: t.experienceYears === null || t.experienceYears === undefined ? "" : String(t.experienceYears),
  joiningDate: t.joiningDate ?? "",
  employmentType: t.employmentType ?? "",
  subjectIds: [...(t.subjectIds ?? [])],
  maxPeriodsPerDay: t.maxPeriodsPerDay === null ? "" : String(t.maxPeriodsPerDay),
  maxPeriodsPerWeek: t.maxPeriodsPerWeek === null ? "" : String(t.maxPeriodsPerWeek),
  offDays: [...(t.offDays ?? [])],
  // A teacher who is changed is not given a login here (their page does that), so no email is asked for it.
  giveLogin: false,
});

/** A box that takes only digits, at most `max` of them (a PIN code, years, a count). */
export const onlyDigits =
  (max: number) =>
  (typed: string): string =>
    typed.replace(/\D/g, "").slice(0, max);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const addDays = (day: string, days: number) => new Date(new Date(`${day}T00:00:00.000Z`).getTime() + days * 86400000).toISOString().slice(0, 10);

/** The days a teacher usually joins on, to pick in one click: today, tomorrow, next Monday, the 1st of next month (each day once). */
export function joiningShortcuts(today: string): { label: string; value: string }[] {
  const date = new Date(`${today}T00:00:00.000Z`);
  const weekday = date.getUTCDay() || 7; // Monday 1 ... Sunday 7
  const firstOfNext = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  const all = [
    { label: "Today", value: today },
    { label: "Tomorrow", value: addDays(today, 1) },
    { label: "Next Monday", value: addDays(today, 8 - weekday) },
    { label: `1 ${MONTHS[firstOfNext.getUTCMonth()]}`, value: firstOfNext.toISOString().slice(0, 10) },
  ];
  return all.filter((s, i) => all.findIndex((o) => o.value === s.value) === i);
}

/** The furthest a joining date can be: a year from today (the server's rule). */
export const latestJoiningDate = () => daysFromNow(TEACHER_LIMITS.daysBeforeJoining);

/** The dates of birth a teacher can have: 18 to 75 years old today. */
export function birthDateRange(today: string = todayInIndia()): { min: string; max: string } {
  const [y, m, d] = today.split("-");
  return { min: `${Number(y) - TEACHER_LIMITS.maxAge - 1}-${m}-${d}`, max: `${Number(y) - TEACHER_LIMITS.minAge}-${m}-${d}` };
}

