/**
 * Add teacher on the phone: the boxes, the school's rules for them, the checks (the server's words) and the one request it sends.
 * The same rules as the website (FrontEnd-React: constants/teacherFields.ts, utils/teachers.ts, utils/teacherOwn.ts).
 */
import { isPersonName, nameLettersMessage } from '@/shared/rules/personName';
import { todayInIndia } from '@/core/utils/dates';
import type {
  CustomFieldDef,
  FieldMode,
} from '@/features/students/admit/model';

export type TeacherDetail =
  | 'mobile'
  | 'gender'
  | 'dateOfBirth'
  | 'email'
  | 'address'
  | 'city'
  | 'state'
  | 'pincode'
  | 'employeeCode'
  | 'designation'
  | 'qualification'
  | 'experienceYears'
  | 'joiningDate'
  | 'employmentType'
  | 'subjects';

export interface TeacherSettings {
  fields: Partial<Record<TeacherDetail, FieldMode>>;
  customFields: CustomFieldDef[];
}

export const EMPLOYMENT = [
  { id: 'full_time', label: 'Full time' },
  { id: 'part_time', label: 'Part time' },
  { id: 'contract', label: 'Contract' },
];
export const DAYS = [
  { id: '1', label: 'Mon' },
  { id: '2', label: 'Tue' },
  { id: '3', label: 'Wed' },
  { id: '4', label: 'Thu' },
  { id: '5', label: 'Fri' },
  { id: '6', label: 'Sat' },
  { id: '7', label: 'Sun' },
];
const LIMITS = {
  minAge: 18,
  maxAge: 75,
  maxExperience: 60,
  perDay: 12,
  perWeek: 70,
  daysBeforeJoining: 366,
};

export interface TeacherValues {
  name: string;
  gender: string;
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
  employmentType: string;
  subjectIds: string[];
  maxPeriodsPerDay: string;
  maxPeriodsPerWeek: string;
  offDays: string[];
  giveLogin: boolean;
  /** The school's own fields, by key. */
  own: Record<string, string | boolean>;
}
export type TeacherKey = Exclude<keyof TeacherValues, 'own'>;
export type Problems = Record<string, string>;

export const emptyTeacher = (): TeacherValues => ({
  name: '',
  gender: '',
  dateOfBirth: '',
  mobile: '',
  email: '',
  addressLine1: '',
  city: '',
  state: '',
  pincode: '',
  employeeCode: '',
  designation: '',
  qualification: '',
  experienceYears: '',
  joiningDate: '',
  employmentType: '',
  subjectIds: [],
  maxPeriodsPerDay: '',
  maxPeriodsPerWeek: '',
  offDays: [],
  // Ticked as the form opens: most teachers are given a login (an invitation to their email).
  giveLogin: true,
  own: {},
});

/** The steps; Job details is left out when the school asks none of its boxes and has no field of its own. */
export type TeacherStepKey = 'personal' | 'job' | 'teaching';
const STEP_OF: Record<string, TeacherStepKey> = {
  name: 'personal',
  gender: 'personal',
  dateOfBirth: 'personal',
  mobile: 'personal',
  email: 'personal',
  addressLine1: 'personal',
  city: 'personal',
  state: 'personal',
  pincode: 'personal',
  giveLogin: 'personal',
  employeeCode: 'job',
  designation: 'job',
  qualification: 'job',
  experienceYears: 'job',
  joiningDate: 'job',
  employmentType: 'job',
  subjectIds: 'teaching',
  maxPeriodsPerDay: 'teaching',
  maxPeriodsPerWeek: 'teaching',
  offDays: 'teaching',
};

export const modeOf = (
  settings: TeacherSettings | undefined,
  detail: TeacherDetail,
): FieldMode => settings?.fields[detail] ?? 'optional';

export const ownAsked = (settings: TeacherSettings | undefined) =>
  (settings?.customFields ?? []).filter(f => f.mode !== 'hidden');

export function stepsFor(
  settings: TeacherSettings | undefined,
): { key: TeacherStepKey; label: string }[] {
  const job = (
    [
      'employeeCode',
      'designation',
      'qualification',
      'employmentType',
      'joiningDate',
      'experienceYears',
    ] as const
  ).some(d => modeOf(settings, d) !== 'hidden');
  return [
    { key: 'personal', label: 'Personal' },
    ...(job || ownAsked(settings).length > 0
      ? [{ key: 'job' as const, label: 'Job details' }]
      : []),
    { key: 'teaching', label: 'Teaching' },
  ];
}

/** The step a box belongs to, by the path its message is shown under (the server's `address.city` too). */
export function stepOfPath(path: string): TeacherStepKey | null {
  const named: Record<string, string> = {
    'address.line1': 'addressLine1',
    'address.city': 'city',
    'address.state': 'state',
    'address.pincode': 'pincode',
  };
  if (path.startsWith('custom.')) {
    return 'job';
  }
  return STEP_OF[named[path] ?? path.split('.')[0]] ?? null;
}

/** The box a server path is about. */
export const keyOfPath = (path: string): string => {
  const named: Record<string, string> = {
    'address.line1': 'addressLine1',
    'address.city': 'city',
    'address.state': 'state',
    'address.pincode': 'pincode',
  };
  return named[path] ?? path;
};

const isMobile = (v: string) => /^[6-9]\d{9}$/.test(v);
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** The 10 digits of a number typed with a +91, a 0 or spaces. */
export function nationalNumber(value: string): string {
  let digits = value.replace(/[\s\-().]/g, '');
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (/^91\d{10}$/.test(digits)) {
    digits = digits.slice(2);
  } else if (/^0\d{10}$/.test(digits)) {
    digits = digits.slice(1);
  }
  return digits;
}

const NEEDED: Record<TeacherDetail, string> = {
  mobile: 'Enter the mobile number',
  gender: 'Choose the gender',
  dateOfBirth: 'Enter the date of birth',
  email: 'Enter the email',
  address: 'Enter the house and street',
  city: 'Enter the city or village',
  state: 'Choose the state',
  pincode: 'Enter the PIN code',
  employeeCode: 'Enter the employee code',
  designation: 'Enter the designation',
  qualification: 'Enter the qualification',
  experienceYears: 'Enter the years of experience',
  joiningDate: 'Enter the joining date',
  employmentType: 'Choose the employment type',
  subjects: 'Choose at least one subject',
};
const BOX_OF: Record<TeacherDetail, TeacherKey> = {
  mobile: 'mobile',
  gender: 'gender',
  dateOfBirth: 'dateOfBirth',
  email: 'email',
  address: 'addressLine1',
  city: 'city',
  state: 'state',
  pincode: 'pincode',
  employeeCode: 'employeeCode',
  designation: 'designation',
  qualification: 'qualification',
  experienceYears: 'experienceYears',
  joiningDate: 'joiningDate',
  employmentType: 'employmentType',
  subjects: 'subjectIds',
};

function ageOn(born: string, day: string) {
  const [by, bm, bd] = born.split('-').map(Number);
  const [y, m, d] = day.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

const tidy = (t: string) => t.trim().replace(/\s+/g, ' ');

function ownProblem(f: CustomFieldDef, raw: string): string | undefined {
  if (f.type === 'number') {
    return /^-?\d+(\.\d+)?$/.test(raw) && Math.abs(Number(raw)) <= 1e12
      ? undefined
      : `Enter a number for ${f.label}`;
  }
  if (f.type === 'choice') {
    return f.options.includes(raw)
      ? undefined
      : `Choose the ${f.label} from the list`;
  }
  if (f.type === 'text' && raw.length > 200) {
    return `Keep the ${f.label} under 200 characters`;
  }
}

/** What is wrong with the school's own boxes, by `custom.<key>` (Add teacher and Add staff). */
export function ownProblems(
  fields: readonly CustomFieldDef[],
  own: TeacherValues['own'],
): Problems {
  const problems: Problems = {};
  for (const f of fields) {
    if (f.type === 'yesNo') {
      continue;
    }
    const raw = tidy(String(own[f.key] ?? ''));
    if (!raw) {
      if (f.mode === 'required') {
        problems[`custom.${f.key}`] = `${
          f.type === 'choice' || f.type === 'date' ? 'Choose' : 'Enter'
        } the ${f.label}`;
      }
    } else {
      const wrong = ownProblem(f, raw);
      if (wrong) {
        problems[`custom.${f.key}`] = wrong;
      }
    }
  }
  return problems;
}

/** The answers that are sent: a yes / no only when ticked, an empty box not at all, a number as a number. */
export function ownAnswers(
  fields: readonly CustomFieldDef[],
  values: TeacherValues['own'],
) {
  const own: Record<string, string | number | boolean> = {};
  for (const f of fields) {
    const value = values[f.key];
    if (f.type === 'yesNo') {
      if (value === true) {
        own[f.key] = true;
      }
      continue;
    }
    const text = tidy(String(value ?? ''));
    if (text) {
      own[f.key] = f.type === 'number' ? Number(text) : text;
    }
  }
  return own;
}

/** What is wrong with the boxes, by box (the server says the same words again). */
export function check(
  v: TeacherValues,
  settings: TeacherSettings | undefined,
): Problems {
  const problems: Problems = {};
  const shown = (d: TeacherDetail) => modeOf(settings, d) !== 'hidden';
  const today = todayInIndia();
  if (!v.name.trim()) {
    problems.name = "Enter the teacher's name";
  } else if (!isPersonName(v.name)) {
    problems.name = nameLettersMessage("teacher's name");
  }
  if (v.mobile.trim() && !isMobile(nationalNumber(v.mobile))) {
    problems.mobile =
      'Enter a 10-digit mobile number starting with 6, 7, 8 or 9';
  }
  const loginEmail = v.giveLogin;
  if (
    (shown('email') || loginEmail) &&
    v.email.trim() &&
    (!isEmail(v.email) || v.email.trim().length > 254)
  ) {
    problems.email = 'Enter a valid email address';
  }
  if (loginEmail && !v.email.trim()) {
    problems.email = 'Enter the email: the login invitation is sent to it';
  }
  if (shown('dateOfBirth') && v.dateOfBirth) {
    const age = ageOn(v.dateOfBirth, today);
    if (age < LIMITS.minAge || age > LIMITS.maxAge) {
      problems.dateOfBirth = `A teacher must be ${LIMITS.minAge} to ${LIMITS.maxAge} years old`;
    }
  }
  if (shown('joiningDate') && v.joiningDate) {
    const furthest = new Date(
      new Date(`${today}T00:00:00.000Z`).getTime() +
        LIMITS.daysBeforeJoining * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    if (v.joiningDate > furthest) {
      problems.joiningDate =
        'The joining date cannot be more than a year ahead';
    }
  }
  if (
    shown('pincode') &&
    v.pincode.trim() &&
    !/^\d{6}$/.test(v.pincode.trim())
  ) {
    problems.pincode = 'PIN code is 6 digits';
  }
  if (shown('experienceYears') && v.experienceYears.trim()) {
    const years = Number(v.experienceYears);
    if (!Number.isInteger(years) || years < 0 || years > LIMITS.maxExperience) {
      problems.experienceYears = `Experience is 0 to ${LIMITS.maxExperience} whole years`;
    }
  }
  for (const [key, max, what] of [
    ['maxPeriodsPerDay', LIMITS.perDay, 'a day'],
    ['maxPeriodsPerWeek', LIMITS.perWeek, 'a week'],
  ] as const) {
    if (!v[key].trim()) {
      continue;
    }
    const count = Number(v[key]);
    if (!Number.isInteger(count) || count < 1 || count > max) {
      problems[key] = `A teacher can take 1 to ${max} periods ${what}`;
    }
  }
  for (const detail of Object.keys(NEEDED) as TeacherDetail[]) {
    if (modeOf(settings, detail) !== 'required') {
      continue;
    }
    const key = BOX_OF[detail];
    const given =
      key === 'subjectIds'
        ? v.subjectIds.length > 0
        : String(v[key]).trim() !== '';
    if (!given && !problems[key]) {
      problems[key] = NEEDED[detail];
    }
  }
  Object.assign(problems, ownProblems(ownAsked(settings), v.own));
  return problems;
}

const orNull = (t: string) => (t.trim() === '' ? null : t.trim());

/** POST /staff/teachers: an empty box is null, numbers are numbers; login access sends the invitation to the email. */
export function toInput(
  v: TeacherValues,
  settings: TeacherSettings | undefined,
): Record<string, unknown> {
  const own = ownAnswers(ownAsked(settings), v.own);
  return {
    name: v.name.trim(),
    gender: v.gender || null,
    dateOfBirth: orNull(v.dateOfBirth),
    mobile: nationalNumber(v.mobile),
    email: orNull(v.email),
    address: {
      line1: orNull(v.addressLine1),
      city: orNull(v.city),
      state: orNull(v.state),
      pincode: orNull(v.pincode),
    },
    employeeCode: orNull(v.employeeCode),
    designation: orNull(v.designation),
    qualification: orNull(v.qualification),
    experienceYears:
      v.experienceYears.trim() === '' ? null : Number(v.experienceYears),
    joiningDate: orNull(v.joiningDate),
    employmentType: v.employmentType || null,
    subjectIds: v.subjectIds,
    maxPeriodsPerDay:
      v.maxPeriodsPerDay.trim() === '' ? null : Number(v.maxPeriodsPerDay),
    maxPeriodsPerWeek:
      v.maxPeriodsPerWeek.trim() === '' ? null : Number(v.maxPeriodsPerWeek),
    offDays: v.offDays.map(Number),
    ...(Object.keys(own).length > 0 ? { custom: own } : {}),
    ...(v.giveLogin ? { giveLogin: true } : {}),
  };
}
