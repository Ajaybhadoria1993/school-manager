/**
 * Add staff on the phone (2026-12-07): a person who works for the school without teaching, like the website's Add staff
 * (FrontEnd-React/src/utils/staffMembers.ts). The name, the role and the mobile number are needed, the email too when "Give login access"
 * is on (it is their login, and an invitation goes to it); what else is filled must be right. The server says the same and has the last word.
 */
import { isPersonName, nameLettersMessage } from '@/shared/rules/personName';
import { nationalNumber, ownAnswers, ownProblems } from '@/features/teachers/add/model';
import type {
  CustomFieldDef,
  FieldMode,
} from '@/features/students/admit/model';

/** The usual details the school decides about (Staff > Manage fields; the website's constants/staffFields.ts). */
export type StaffDetail =
  | 'mobile'
  | 'gender'
  | 'dateOfBirth'
  | 'email'
  | 'address'
  | 'city'
  | 'state'
  | 'pincode'
  | 'designation'
  | 'employeeCode'
  | 'joiningDate';

export interface StaffSettings {
  fields: Partial<Record<StaffDetail, FieldMode>>;
  customFields: CustomFieldDef[];
}

export const staffModeOf = (
  settings: StaffSettings | null | undefined,
  detail: StaffDetail,
): FieldMode => settings?.fields[detail] ?? 'optional';

export const staffOwnAsked = (settings: StaffSettings | null | undefined) =>
  (settings?.customFields ?? []).filter(f => f.mode !== 'hidden');

/** The box of each, and what is said when a mandatory one is empty (the server's words). */
const NEEDED: Record<StaffDetail, [keyof StaffValues, string]> = {
  mobile: ['mobile', 'Enter the mobile number'],
  gender: ['gender', 'Choose the gender'],
  dateOfBirth: ['dateOfBirth', 'Enter the date of birth'],
  email: ['email', 'Enter the email'],
  address: ['addressLine1', 'Enter the house and street'],
  city: ['city', 'Enter the city or village'],
  state: ['state', 'Choose the state'],
  pincode: ['pincode', 'Enter the PIN code'],
  designation: ['designation', 'Enter the designation'],
  employeeCode: ['employeeCode', 'Enter the employee code'],
  joiningDate: ['joiningDate', 'Enter the joining date'],
};

/** The roles of the website's list (FrontEnd-React/src/constants/staffMembers.ts STAFF_ROLES), Other last. */
export const STAFF_ROLES: { id: string; label: string }[] = [
  { id: 'owner', label: 'Owner' },
  { id: 'chairman', label: 'Chairman' },
  { id: 'director', label: 'Director' },
  { id: 'principal', label: 'Principal' },
  { id: 'vice_principal', label: 'Vice principal' },
  { id: 'accountant', label: 'Accountant' },
  { id: 'receptionist', label: 'Receptionist' },
  { id: 'management', label: 'Management' },
  { id: 'coordinator', label: 'Coordinator' },
  { id: 'clerk', label: 'Clerk / office staff' },
  { id: 'librarian', label: 'Librarian' },
  { id: 'lab_assistant', label: 'Lab assistant' },
  { id: 'counsellor', label: 'Counsellor' },
  { id: 'nurse', label: 'Nurse' },
  { id: 'it_support', label: 'IT / computer support' },
  { id: 'transport', label: 'Transport manager' },
  { id: 'driver', label: 'Driver' },
  { id: 'security', label: 'Security guard' },
  { id: 'peon', label: 'Peon / attendant' },
  { id: 'housekeeping', label: 'Housekeeping' },
  { id: 'warden', label: 'Hostel warden' },
  { id: 'other', label: 'Other' },
];

/** The people who run the school (the server's LEADER_ROLES): what one may do is chosen while they are added. */
export const LEADER_ROLES: readonly string[] = ['owner', 'chairman', 'director', 'principal', 'vice_principal'];
/** The posts that do not teach (the server's NON_TEACHING_ROLES, 2026-12-27, owner): no Also a teacher switch for them. */
export const NON_TEACHING_ROLES: readonly string[] = ['driver', 'security', 'peon', 'housekeeping', 'transport'];

/** GET /staff/members/leader-options: who the person signed in may add of them, and what they may give. */
export interface LeaderOptions {
  /** `above`: a post above the main admin's own (asked before adding one). */
  roles: { key: string; label: string; above?: boolean }[];
  /** The main admin's own post; null for anyone else. */
  adminPost?: string | null;
  groups: { key: string; label: string; items: { key: string; label: string }[] }[];
  full: boolean;
  /** They have the subscription themselves, so they may give it. */
  subscription?: boolean;
}

export const allAccess = (options: LeaderOptions) => options.groups.flatMap(g => g.items.map(i => i.key));

/** A box that needs another (the website's IMPLIES): turning the needed one off turns this off too. */
const needs = (key: string): string | null => {
  const [what, action] = key.split('.');
  const needed: Record<string, string> = {
    'leaves.decide': 'leaves.view',
    'staffleaves.decide': 'staffleaves.view',
    'pickup.release': 'pickup.view',
    'promotion.manage': 'students.view',
    'classes.manage': 'classes.view',
    'years.manage': 'classes.view',
    'fees.collect': 'fees.view',
    'events.collect': 'events.view',
    'promotion.approve': 'promotion.manage',
    'exams.release': 'exams.manage',
    'payroll.undo': 'payroll.manage',
    'staff.status': 'staff.edit',
    'staff.teaching': 'staff.edit',
    'fees.backdate': 'fees.collect',
  };
  if (needed[key]) {
    return needed[key];
  }
  return ['add', 'edit', 'status', 'export', 'settings', 'manage'].includes(action) ? `${what}.view` : null;
};

/** The ticked list after one box is turned on (with what it needs) or off (with what needed it). */
export function toggleAccess(list: string[], key: string, on: boolean, all: string[]): string[] {
  const next = new Set(list);
  if (on) {
    next.add(key);
    // A key added here is visited too, so what it needs comes with it.
    for (const wanted of next) {
      const needed = needs(wanted);
      if (needed && all.includes(needed)) {
        next.add(needed);
      }
    }
  } else {
    next.delete(key);
    // And what stood on one of those cleared goes with it.
    for (let gone = true; gone; ) {
      gone = false;
      for (const k of next) {
        const needed = needs(k);
        if (needed && all.includes(needed) && !next.has(needed)) {
          gone = next.delete(k);
        }
      }
    }
  }
  return all.filter(k => next.has(k));
}

export const MAX_ROLE_OTHER = 40;
const MIN_AGE = 18;
const MAX_AGE = 75;
const CODE_LENGTH = 20;

export interface StaffValues {
  name: string;
  /** A role of the list, or a role the school named ("other:lab technician"), or "other" with a new name. */
  role: string;
  roleOther: string;
  gender: string;
  mobile: string;
  email: string;
  giveLogin: boolean;
  dateOfBirth: string;
  addressLine1: string;
  city: string;
  state: string;
  pincode: string;
  alsoTeacher: boolean;
  subjectIds: string[];
  designation: string;
  employeeCode: string;
  joiningDate: string;
  /** The boxes ticked for one of the people who run the school; null: not touched (everything). */
  access: string[] | null;
  /** The Subscription tick, asked by itself: off until turned on. */
  subscription: boolean;
  /** The school's own fields, by key. */
  own: Record<string, string | boolean>;
}

/** By box; the school's own fields by `custom.<key>`. */
export type StaffProblems = Partial<Record<keyof StaffValues, string>> &
  Record<string, string | undefined>;

export const emptyStaff = (): StaffValues => ({
  name: '',
  role: '',
  roleOther: '',
  gender: '',
  mobile: '',
  email: '',
  // Ticked as the form opens, like the website: most people are given a login.
  giveLogin: true,
  dateOfBirth: '',
  addressLine1: '',
  city: '',
  state: '',
  pincode: '',
  alsoTeacher: false,
  subjectIds: [],
  designation: '',
  employeeCode: '',
  joiningDate: '',
  access: null,
  subscription: false,
  own: {},
});

/** The key of a role the school named (the server's namedRoleKey). */
export const namedRoleKey = (name: string) =>
  `other:${name.trim().replace(/\s+/g, ' ').toLowerCase()}`;

const isMobile = (v: string) => /^[6-9]\d{9}$/.test(v);
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

const todayInIndia = () =>
  new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const ageOn = (born: string, day: string) => {
  const [by, bm, bd] = born.split('-').map(Number);
  const [y, m, d] = day.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
};
const yearAhead = () =>
  new Date(Date.parse(`${todayInIndia()}T00:00:00Z`) + 366 * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** What is wrong, by box, in the server's words. `settings`: what the school asks. */
export function check(
  v: StaffValues,
  settings?: StaffSettings | null,
): StaffProblems {
  const problems: StaffProblems = {};
  if (!v.name.trim()) {
    problems.name = 'Enter the name';
  } else if (!isPersonName(v.name)) {
    problems.name = nameLettersMessage('name');
  }
  if (!v.role) {
    problems.role = 'Choose the role';
  }
  if (v.role === 'other') {
    const written = v.roleOther.trim().replace(/\s+/g, ' ');
    if (!written) {
      problems.roleOther = "Enter the role's name";
    } else if (written.length > MAX_ROLE_OTHER) {
      problems.roleOther = `Keep the role's name under ${MAX_ROLE_OTHER} characters`;
    }
  }
  if (v.mobile.trim() && !isMobile(nationalNumber(v.mobile))) {
    problems.mobile =
      'Enter a 10-digit mobile number starting with 6, 7, 8 or 9';
  }
  if (v.email.trim() && !isEmail(v.email)) {
    problems.email = 'Enter a valid email address';
  } else if (v.giveLogin && !v.email.trim()) {
    problems.email = 'Enter the email: it is their login';
  }
  if (v.dateOfBirth) {
    const age = ageOn(v.dateOfBirth, todayInIndia());
    if (age < MIN_AGE || age > MAX_AGE) {
      problems.dateOfBirth = `A staff member must be ${MIN_AGE} to ${MAX_AGE} years old`;
    }
  }
  if (v.joiningDate && v.joiningDate > yearAhead()) {
    problems.joiningDate = 'The joining date cannot be more than a year ahead';
  }
  if (
    v.employeeCode.trim() &&
    !new RegExp(`^[A-Za-z0-9-]{1,${CODE_LENGTH}}$`).test(v.employeeCode.trim())
  ) {
    problems.employeeCode = `The employee code is letters, digits and - only, up to ${CODE_LENGTH}`;
  }
  if (v.pincode && !/^\d{6}$/.test(v.pincode)) {
    problems.pincode = 'PIN code is 6 digits';
  }
  for (const detail of Object.keys(NEEDED) as StaffDetail[]) {
    const [key, message] = NEEDED[detail];
    if (
      staffModeOf(settings, detail) === 'required' &&
      !String(v[key] ?? '').trim() &&
      !problems[key]
    ) {
      problems[key] = message;
    }
  }
  Object.assign(problems, ownProblems(staffOwnAsked(settings), v.own));
  return problems;
}

const orNull = (text: string) => (text.trim() === '' ? null : text.trim());

/** What is sent (POST /staff/members). A role the school named goes as Other with its name. */
export function toInput(
  v: StaffValues,
  named: { key: string; label: string }[],
  leaders?: LeaderOptions | null,
  settings?: StaffSettings | null,
) {
  const own = ownAnswers(staffOwnAsked(settings), v.own);
  const picked = named.find(r => r.key === v.role);
  const role = picked ? 'other' : v.role;
  let access:
    | (({ full: true } | { full: false; permissions: string[] }) & {
        subscription?: true;
      })
    | undefined;
  if (leaders?.roles.some(r => r.key === role)) {
    const all = allAccess(leaders);
    const ticked = all.filter(k => (v.access ?? all).includes(k));
    access = leaders.full && ticked.length === all.length ? { full: true } : { full: false, permissions: ticked };
    if (leaders.subscription && v.subscription) {
      access.subscription = true;
    }
  }
  return {
    ...(access ? { access } : {}),
    // Sent whenever the school has fields of its own, so that the server holds the mandatory ones.
    ...(staffOwnAsked(settings).length > 0 ? { custom: own } : {}),
    name: v.name.trim(),
    role,
    roleOther: picked
      ? picked.label
      : role === 'other'
      ? orNull(v.roleOther.replace(/\s+/g, ' '))
      : null,
    alsoTeacher: v.alsoTeacher,
    subjectIds: v.alsoTeacher ? v.subjectIds : [],
    email: orNull(v.email.toLowerCase()),
    ...(v.giveLogin ? { giveLogin: true } : {}),
    mobile: nationalNumber(v.mobile),
    gender: v.gender || null,
    dateOfBirth: v.dateOfBirth || null,
    designation: orNull(v.designation),
    employeeCode: orNull(v.employeeCode),
    joiningDate: v.joiningDate || null,
    address: {
      line1: orNull(v.addressLine1),
      city: orNull(v.city),
      state: v.state || null,
      pincode: orNull(v.pincode),
    },
  };
}

/** The box a server message points at. */
export function keyOfPath(path: string): string | null {
  if (path.startsWith('custom.')) {
    return path;
  }
  const named: Record<string, keyof StaffValues> = {
    'address.line1': 'addressLine1',
    'address.city': 'city',
    'address.state': 'state',
    'address.pincode': 'pincode',
  };
  if (named[path]) {
    return named[path];
  }
  return path in emptyStaff() ? path : null;
}
