/**
 * Add student on the phone: what the form holds, the school's rules for it, the checks (the server's own words) and the one admission it
 * sends. The same rules as the website (FrontEnd-React: constants/studentFields.ts, utils/students.ts, utils/admitSteps.ts); the server
 * checks everything again and its answer is shown under the boxes.
 */
import { isPersonName, nameLettersMessage } from '@/shared/rules/personName';
import { todayInIndia } from '@/core/utils/dates';

export type FieldMode = 'required' | 'optional' | 'hidden';
export type Relation = 'Father' | 'Mother' | 'Guardian' | 'Other';
export type CustomType = 'text' | 'number' | 'date' | 'yesNo' | 'choice';

export interface CustomFieldDef {
  key: string;
  label: string;
  type: CustomType;
  options: string[];
  mode: FieldMode;
  classNumbers?: number[];
}
export interface StepDef {
  key: string;
  name: string;
}
export interface Placement {
  key: string;
  step: string;
}
/** What `GET /students/settings` says (only what the form needs). */
export interface AdmitSettings {
  fields: Record<string, FieldMode>;
  customFields: CustomFieldDef[];
  steps: StepDef[];
  placements: Placement[];
}

export interface PlaceClass {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

export const GENDERS = ['Male', 'Female', 'Other'] as const;
export const RELATIONS: Relation[] = ['Father', 'Mother', 'Guardian', 'Other'];
/** What "Primary" means, in one line, on the primary parent's card (the website says the same). */
export const PRIMARY_MEANS = 'Parent app login: the WhatsApp code comes to this number.';
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const CATEGORIES = [
  'General',
  'OBC',
  'SC',
  'ST',
  'EWS',
  'Prefer not to say',
];
export const RELIGIONS = [
  'Hindu',
  'Muslim',
  'Christian',
  'Sikh',
  'Buddhist',
  'Jain',
  'Parsi',
  'Other',
  'Prefer not to say',
];
/** The nationality list (2026-12-27, owner): India at the top and to start with; the website has the same. */
export const NATIONALITIES = ['India', 'Nepal', 'Bhutan', 'Bangladesh', 'Sri Lanka', 'Myanmar', 'Afghanistan', 'Tibet (refugee)', 'Other'];
export const DISABILITIES = [
  'None',
  'Blindness',
  'Low vision',
  'Hearing impairment',
  'Speech and language',
  'Locomotor disability',
  'Intellectual disability',
  'Specific learning disability',
  'Autism spectrum disorder',
  'Cerebral palsy',
  'Multiple disabilities',
  'Other',
];
export const STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
];

const MIN_AGE = 2;
const MAX_AGE = 25;

/** The details a school may switch on or off, with the words said when a needed one is empty (the server's words). */
const NEED: Record<string, string> = {
  lastName: 'Enter the last name',
  gender: 'Choose the gender',
  dateOfBirth: 'Choose the date of birth',
  guardianName: 'Add a parent: enter the name',
  guardianMobile: 'Enter the mobile number',
  admissionDate: 'Choose the admission date',
  category: 'Choose the category',
  bloodGroup: 'Choose the blood group',
  secondParent:
    'Add both parents: the father and the mother (a name is enough for the one without a mobile number)',
  guardianOccupation: 'Enter the occupation',
  addressLine1: 'Enter the street address',
  addressArea: 'Enter the area or landmark',
  addressCity: 'Enter the city',
  addressState: 'Choose the state',
  addressPincode: 'PIN code is 6 digits',
  aadhaarNumber: 'Enter the Aadhaar number',
  samagraId: 'Enter the Samagra ID',
  apaarId: 'Enter the APAAR ID',
  pen: 'Enter the PEN',
  srNumber: 'Enter the SR / Scholar number',
  formNumber: 'Enter the form number',
  previousSchoolName: "Enter the previous school's name",
  previousSchoolLastClass: 'Enter the last class at the previous school',
  previousSchoolTcNumber: 'Enter the TC number',
  previousSchoolTcDate: 'Choose the TC date',
  religion: 'Choose the religion',
  nationality: 'Enter the nationality',
  emergencyMobile: 'Enter the emergency / WhatsApp number',
  disability: 'Choose the disability (or None)',
  medicalNotes: 'Enter the medical conditions (or None)',
  feeConcession: 'Enter the fee concession',
  transportRoute: 'Enter where the bus picks the student up',
  transportStop: 'Enter where the bus drops the student',
};

/** The box each needed detail is about. */
const PATH_OF: Record<string, string> = {
  addressLine1: 'address.line1',
  addressArea: 'address.line2',
  addressCity: 'address.city',
  addressState: 'address.state',
  addressPincode: 'address.pincode',
  previousSchoolName: 'previousSchool.name',
  previousSchoolLastClass: 'previousSchool.lastClass',
  previousSchoolTcNumber: 'previousSchool.tcNumber',
  previousSchoolTcDate: 'previousSchool.tcDate',
};

/** The details that can be put in any step, and the step each is in until the school moves it. */
const MOVABLE: { key: string; step: string }[] = [
  { key: 'bloodGroup', step: 'personal' },
  { key: 'formNumber', step: 'academic' },
  { key: 'srNumber', step: 'academic' },
  { key: 'pen', step: 'academic' },
  { key: 'aadhaarNumber', step: 'academic' },
  { key: 'emergencyMobile', step: 'parents' },
  { key: 'rteSeat', step: 'parents' },
  { key: 'bpl', step: 'parents' },
  { key: 'hosteler', step: 'parents' },
  { key: 'tuitionOnly', step: 'parents' },
  { key: 'religion', step: 'more' },
  { key: 'samagraId', step: 'more' },
  { key: 'apaarId', step: 'more' },
  { key: 'nationality', step: 'more' },
  { key: 'disability', step: 'more' },
  { key: 'medicalNotes', step: 'more' },
  { key: 'transportRoute', step: 'more' },
  { key: 'transportStop', step: 'more' },
];
const MOVABLE_KEYS = new Set(MOVABLE.map(m => m.key));
export const isMovable = (key: string) => MOVABLE_KEYS.has(key);

export const RECORD_KEYS = [
  'aadhaarNumber',
  'samagraId',
  'apaarId',
  'pen',
  'srNumber',
  'formNumber',
  'religion',
  'nationality',
  'emergencyMobile',
  'disability',
  'medicalNotes',
  'feeConcession',
  'transportRoute',
  'transportStop',
] as const;
export type RecordKey = (typeof RECORD_KEYS)[number];

export interface Draft {
  key: string;
  mobile: string;
  name: string;
  relation: Relation | '';
  isPrimary: boolean;
  alternateMobile: string;
  email: string;
  occupation: string;
  /** The parent the school already has with this number (kept as they are). */
  match: GuardianMatch | null;
  lookedUp: string | null;
  /** Whether this child is related to the found parent's children; undefined until answered. */
  sibling?: boolean;
  /** How, once it is said they are. */
  familyRelation?: string;
}
export interface GuardianMatch {
  id: string;
  name: string;
  mobile: string | null;
  alternateMobile: string | null;
  email: string | null;
  occupation: string | null;
  children: { name: string; relation?: string; inactive?: boolean }[];
}

export type Values = {
  firstName: string;
  lastName: string;
  gender: string;
  dateOfBirth: string;
  admissionDate: string;
  classId: string;
  sectionId: string;
  rollNumber: string;
  studentType: 'new' | 'old';
  guardians: Draft[];
  address: {
    line1: string;
    line2: string;
    city: string;
    state: string;
    pincode: string;
  };
  bloodGroup: string;
  category: string;
  previousSchool: {
    name: string;
    lastClass: string;
    tcNumber: string;
    tcDate: string;
  };
  rteSeat: boolean;
  bpl: boolean;
  hosteler: boolean;
  tuitionOnly: boolean;
  /** The school bus: switched on, and the route (no boarding stop is asked). */
  busOn: boolean;
  busRouteId: string;
  custom: Record<string, string | boolean>;
} & Record<RecordKey, string>;

export type Errors = Record<string, string>;

/** The relations offered between two children of one number; any other word can be typed (the website's list). */
export const FAMILY_RELATIONS = ['Brother', 'Sister', 'Cousin brother', 'Cousin sister'];

/** A father's and a mother's number find the same children: the question answered on one card is not asked again on the other. */
export const answeredElsewhere = (guardians: Draft[], index: number) => {
  const own = guardians[index];
  return (
    own.sibling === undefined &&
    guardians.some((o, i) => i !== index && o.sibling === true && o.match?.children.some(c => own.match?.children.some(x => x.name === c.name)))
  );
};

/** A number another student has: it is taken only for a relative of that child (the website's words). */
/**
 * A parent the school has, with children here, and this child is a relative of theirs: the number is shared, but this child keeps its own
 * father or mother. The boxes hold the parent's saved details to be changed; what differs is saved for this child only.
 */
export const ownDetails = (guardians: Draft[], index: number) => {
  const g = guardians[index];
  return !!g.match?.children.length && (g.sibling === true || answeredElsewhere(guardians, index));
};

/** A place for a parent with nothing typed in it. */
export const isBlankGuardian = (g: Draft) =>
  !g.match &&
  !g.name.trim() &&
  !g.mobile &&
  !g.alternateMobile &&
  !g.email.trim() &&
  !g.occupation.trim();

export const childrenOf = (match: GuardianMatch) =>
  match.children.map(c => (c.inactive ? `${c.name} (inactive)` : c.name)).join(', ');
export const numberTaken = (match: GuardianMatch) =>
  `This number is already ${match.name}'s, parent of ${childrenOf(match)}. If they are not related, enter another number for the parent login`;

let counter = 0;
export const newGuardian = (
  isPrimary: boolean,
  relation: Relation | '' = '',
): Draft => ({
  key: `g${++counter}`,
  mobile: '',
  name: '',
  relation,
  isPrimary,
  alternateMobile: '',
  email: '',
  occupation: '',
  match: null,
  lookedUp: null,
});

export function emptyValues(rules: Record<string, FieldMode>): Values {
  const records = Object.fromEntries(RECORD_KEYS.map(k => [k, ''])) as Record<
    RecordKey,
    string
  >;
  // India to start with, where the school asks the nationality.
  if ((rules.nationality ?? 'hidden') !== 'hidden') records.nationality = 'India';
  return {
    firstName: '',
    lastName: '',
    gender: '',
    dateOfBirth: '',
    admissionDate: todayInIndia(),
    classId: '',
    sectionId: '',
    rollNumber: '',
    studentType: 'new',
    guardians:
      rules.secondParent === 'required'
        ? [newGuardian(true, 'Father'), newGuardian(false, 'Mother')]
        : [newGuardian(true, 'Father')],
    address: { line1: '', line2: '', city: '', state: '', pincode: '' },
    bloodGroup: '',
    category: '',
    previousSchool: { name: '', lastClass: '', tcNumber: '', tcDate: '' },
    rteSeat: false,
    bpl: false,
    hosteler: false,
    tuitionOnly: false,
    busOn: false,
    busRouteId: '',
    custom: {},
    ...records,
  };
}

/** One child of an inquiry (2026-12-29: an inquiry may name several, each admitted on their own). */
export interface FromInquiryChild {
  id: string;
  name: string;
  dob: string | null;
  gender: 'male' | 'female' | 'other' | null;
  classId: string | null;
  previousSchool: string | null;
  admittedStudentId: string | null;
}

/**
 * What a family said when they inquired (the website's Admit): each child, the class when the school still has it, the parent who came, and
 * once one of the children is admitted, that child's parents and address (`family`), so the next child's are not typed again.
 */
export interface FromInquiry {
  id: string;
  parentName: string;
  mobile: string;
  email: string | null;
  children: FromInquiryChild[];
  family: {
    guardians: { mobile: string; relation: string; isPrimary: boolean }[];
    address: { line1: string | null; line2: string | null; city: string | null; state: string | null; pincode: string | null };
  } | null;
}

/** The child being admitted: the one whose Admit was pressed, else the first still waiting. */
export const inquiryChildOf = (i: FromInquiry, childId?: string) =>
  i.children.find(c => c.id === childId) ??
  i.children.find(c => !c.admittedStudentId) ??
  i.children[0];

export function valuesFromInquiry(
  empty: Values,
  i: FromInquiry,
  classes: PlaceClass[],
  childId?: string,
): Values {
  const child = inquiryChildOf(i, childId);
  const words = (child?.name ?? '').trim().split(/\s+/);
  const klass = classes.find(c => c.id === child?.classId);
  // A brother or sister of theirs is admitted already: their parents (looked up by number as the form opens) and their address.
  const family = i.family?.guardians.length ? i.family : null;
  const guardians: Draft[] = family
    ? family.guardians.map((g, n) => ({
        ...newGuardian(g.isPrimary, g.relation as Relation),
        mobile: g.mobile,
        ...(n === 0 ? { sibling: true } : {}),
      }))
    : [
        // The parent who came: the father until the desk says otherwise.
        {
          ...empty.guardians[0],
          name: i.parentName,
          mobile: i.mobile,
          email: i.email ?? '',
        },
        ...empty.guardians.slice(1),
      ];
  if (family && !guardians.some(g => g.isPrimary)) {
    guardians[0].isPrimary = true;
  }
  return {
    ...empty,
    firstName: words.length > 1 ? words.slice(0, -1).join(' ') : words[0] ?? '',
    lastName: words.length > 1 ? words[words.length - 1] : '',
    gender: child?.gender
      ? { male: 'Male', female: 'Female', other: 'Other' }[child.gender]
      : empty.gender,
    dateOfBirth: child?.dob ?? '',
    classId: klass?.id ?? '',
    sectionId: klass?.sections.length === 1 ? klass.sections[0].id : '',
    guardians,
    ...(family
      ? {
          address: {
            ...empty.address,
            line1: family.address.line1 ?? '',
            line2: family.address.line2 ?? '',
            city: family.address.city ?? '',
            state: family.address.state ?? '',
            pincode: family.address.pincode ?? '',
          },
        }
      : {}),
    previousSchool: {
      ...empty.previousSchool,
      name: child?.previousSchool ?? '',
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Classes and the rules of one admission.
// ---------------------------------------------------------------------------------------------------------------------------

const CLASS_WORDS = new Set(['class', 'std', 'standard', 'grade', 'cls']);
const ROMAN: Record<string, number> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
  xi: 11,
  xii: 12,
};

/** The number of a class from 1 to 12 read from its name ("Class 5", "V", "5th"), or null (Nursery, LKG...). */
export function classNumber(name: string): number | null {
  const first = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(w => w && !CLASS_WORDS.has(w))[0];
  if (!first) {
    return null;
  }
  const digits = /^(\d{1,2})(st|nd|rd|th)?$/.exec(first);
  const number = digits ? Number(digits[1]) : ROMAN[first];
  return number >= 1 && number <= 12 ? number : null;
}

/** What the school needs of this admission: the address is always needed and the category always asked; the previous school only from Class 1. */
export function effectiveRules(
  rules: Record<string, FieldMode>,
  className: string | null | undefined,
): Record<string, FieldMode> {
  // 2026-12-22 (the owner): only the first name and the class are always needed. A school that has not said anything about these
  // (a server older than this) keeps them needed, as before.
  const next: Record<string, FieldMode> = { ...rules };
  for (const key of [
    'lastName',
    'gender',
    'dateOfBirth',
    'guardianName',
    'guardianMobile',
    'addressLine1',
    'addressCity',
    'addressState',
    'addressPincode',
    'previousSchoolName',
  ]) {
    next[key] ??= 'required';
  }
  if (!className || classNumber(className) === null) {
    for (const key of [
      'previousSchoolName',
      'previousSchoolLastClass',
      'previousSchoolTcNumber',
    ]) {
      if (next[key] === 'required') {
        next[key] = 'optional';
      }
    }
  }
  return next;
}

/** The school's own fields asked for this class (every one when it has no list of classes). */
export function customFor(
  fields: CustomFieldDef[],
  className: string | null | undefined,
): CustomFieldDef[] {
  return fields.filter(f => {
    if (!f.classNumbers || f.classNumbers.length === 0) {
      return true;
    }
    const n = className ? classNumber(className) : null;
    return n !== null && f.classNumbers.includes(n);
  });
}

// ---------------------------------------------------------------------------------------------------------------------------
// The steps.
// ---------------------------------------------------------------------------------------------------------------------------

export interface Step {
  key: string;
  label: string;
}

const MORE: StepDef = { key: 'more', name: 'More details' };

/** The steps after Parents as the school arranged them (More details is always among them). */
export function afterParents(saved: StepDef[] | undefined): StepDef[] {
  const list: StepDef[] = [];
  const seen = new Set<string>();
  for (const s of saved ?? []) {
    if (
      seen.has(s.key) ||
      !(s.key === 'more' || /^s_[a-z0-9]{4,16}$/.test(s.key))
    ) {
      continue;
    }
    seen.add(s.key);
    list.push(s.key === 'more' ? MORE : s);
  }
  return seen.has('more') ? list : [MORE, ...list];
}

/** Where each detail is asked: the school's placements, then the rest in their usual step. */
export function placementsOf(
  settings: AdmitSettings,
  defs: StepDef[],
): Placement[] {
  const known = new Set<string>([
    ...MOVABLE_KEYS,
    ...settings.customFields.map(f => f.key),
  ]);
  const stepKeys = new Set<string>([
    'personal',
    'academic',
    'parents',
    ...defs.map(s => s.key),
  ]);
  const seen = new Set<string>();
  const kept: Placement[] = [];
  for (const p of settings.placements ?? []) {
    if (!known.has(p.key) || seen.has(p.key)) {
      continue;
    }
    seen.add(p.key);
    kept.push({ key: p.key, step: stepKeys.has(p.step) ? p.step : 'more' });
  }
  const usual = [
    ...MOVABLE,
    ...settings.customFields.map(f => ({ key: f.key, step: 'more' })),
  ];
  return [...kept, ...usual.filter(p => !seen.has(p.key))];
}

const asked = (
  key: string,
  rules: Record<string, FieldMode>,
  custom: CustomFieldDef[],
) => {
  const own = custom.find(f => f.key === key);
  return own
    ? own.mode !== 'hidden'
    : isMovable(key) && (rules[key] ?? 'hidden') !== 'hidden';
};

/** Personal, Academic, Parents, then each later step that has anything the school asks. */
export function stepsOf(
  rules: Record<string, FieldMode>,
  custom: CustomFieldDef[],
  placements: Placement[],
  defs: StepDef[],
): Step[] {
  const later = defs
    .filter(d =>
      placements.some(p => p.step === d.key && asked(p.key, rules, custom)),
    )
    .map(d => ({ key: d.key, label: d.name }));
  return [
    { key: 'personal', label: 'Personal' },
    { key: 'academic', label: 'Academic' },
    { key: 'parents', label: 'Parents' },
    ...later,
  ];
}

/** The detail keys asked in one step. */
export function keysInStep(
  step: string,
  rules: Record<string, FieldMode>,
  custom: CustomFieldDef[],
  placements: Placement[],
): string[] {
  return placements
    .filter(p => p.step === step && asked(p.key, rules, custom))
    .map(p => p.key);
}

const ACADEMIC = new Set([
  'classId',
  'sectionId',
  'rollNumber',
  'admissionDate',
  'previousSchool',
  'studentType',
  'busRouteId',
]);
const PERSONAL = new Set([
  'firstName',
  'lastName',
  'gender',
  'dateOfBirth',
  'category',
  'address',
]);

/** The step a box belongs to, by the path its message is shown under. */
export function stepOfPath(
  path: string,
  placements: Placement[],
): string | null {
  const [root, second] = path.split('.');
  if (ACADEMIC.has(root)) {
    return 'academic';
  }
  if (PERSONAL.has(root)) {
    return 'personal';
  }
  if (root === 'guardians') {
    return 'parents';
  }
  const key = root === 'custom' ? second : root;
  return (
    placements.find(p => p.key === key)?.step ??
    (root === 'custom' ? 'more' : null)
  );
}

// ---------------------------------------------------------------------------------------------------------------------------
// Checks.
// ---------------------------------------------------------------------------------------------------------------------------

const tidy = (t: string) => t.trim().replace(/\s+/g, ' ');
const HAS_LETTER = /\p{L}/u;
export const isMobile = (v: string) => /^[6-9]\d{9}$/.test(v);
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const digits = (v: string) => v.replace(/[\s-]/g, '');

function nameProblem(
  value: string,
  what: string,
  max: number,
  min = 1,
): string | undefined {
  const t = tidy(value);
  if (!t) {
    return `Enter the ${what}`;
  }
  if (t.length < min || t.length > max) {
    return `The ${what} must be ${min} to ${max} characters`;
  }
  if (/[<>]/.test(t)) {
    return `The ${what} cannot contain < or >`;
  }
  if (!HAS_LETTER.test(t)) {
    return `The ${what} must have at least one letter`;
  }
  if (!isPersonName(t)) {
    return nameLettersMessage(what);
  }
}

function textProblem(
  value: string,
  what: string,
  max: number,
): string | undefined {
  const t = tidy(value);
  if (t.length > max) {
    return `Keep the ${what} under ${max} characters`;
  }
  if (/[<>]/.test(t)) {
    return `The ${what} cannot contain < or >`;
  }
}

function dayProblem(
  value: string,
  what: string,
  today: string,
  future: string,
  required = true,
): string | undefined {
  if (!value) {
    return required ? `Choose the ${what}` : undefined;
  }
  if (value > today) {
    return future;
  }
}

const ageOn = (born: string, day: string) => {
  const [by, bm, bd] = born.split('-').map(Number);
  const [y, m, d] = day.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
};

const RECORD_CHECKS: Partial<
  Record<RecordKey, (v: string) => string | undefined>
> = {
  aadhaarNumber: v =>
    /^\d{12}$/.test(digits(v)) ? undefined : 'The Aadhaar number has 12 digits',
  samagraId: v =>
    /^\d{8,9}$/.test(digits(v)) ? undefined : 'Samagra ID is 8 or 9 digits',
  apaarId: v =>
    /^\d{12}$/.test(digits(v)) ? undefined : 'APAAR ID is 12 digits',
  pen: v => (/^\d{11}$/.test(digits(v)) ? undefined : 'PEN is 11 digits'),
  srNumber: v => textProblem(v, 'SR / Scholar number', 30),
  formNumber: v => textProblem(v, 'form number', 20),
  nationality: v => textProblem(v, 'nationality', 40),
  emergencyMobile: v =>
    isMobile(v)
      ? undefined
      : 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9',
  medicalNotes: v => textProblem(v, 'medical notes', 300),
  feeConcession: v => textProblem(v, 'fee concession', 80),
  transportRoute: v => textProblem(v, 'transport route', 60),
  transportStop: v => textProblem(v, 'transport stop', 60),
};

const customNeed = (f: CustomFieldDef) =>
  `${f.type === 'choice' || f.type === 'date' ? 'Choose' : 'Enter'} the ${
    f.label
  }`;

function customProblem(f: CustomFieldDef, text: string): string | undefined {
  if (f.type === 'number') {
    return /^-?\d+(\.\d+)?$/.test(text) && Math.abs(Number(text)) <= 1e12
      ? undefined
      : `Enter a number for ${f.label}`;
  }
  if (f.type === 'choice') {
    return f.options.includes(text)
      ? undefined
      : `Choose the ${f.label} from the list`;
  }
  if (f.type === 'text') {
    return textProblem(text, f.label, 200);
  }
}

/** Everything the server would refuse that can be seen from the boxes alone, with its words. */
export function check(
  v: Values,
  options: {
    rules: Record<string, FieldMode>;
    custom: CustomFieldDef[];
    hasSections: boolean;
  },
): Errors {
  const today = todayInIndia();
  const needs = (key: string) => options.rules[key] === 'required';
  const errors: Errors = {};
  const put = (path: string, message: string | undefined) => {
    if (message && !errors[path]) {
      errors[path] = message;
    }
  };

  put('firstName', nameProblem(v.firstName, 'first name', 50));
  // The last name, gender and birthday are checked when typed, and asked when the school needs them.
  if (tidy(v.lastName) || needs('lastName')) {
    put('lastName', nameProblem(v.lastName, 'last name', 50));
  }
  if (!v.gender && needs('gender')) {
    put('gender', 'Choose the gender');
  }
  if (v.dateOfBirth || needs('dateOfBirth')) {
    put(
      'dateOfBirth',
      dayProblem(
        v.dateOfBirth,
        'date of birth',
        today,
        'The date of birth cannot be in the future',
      ),
    );
  }
  put(
    'admissionDate',
    dayProblem(
      v.admissionDate,
      'admission date',
      today,
      'The admission date cannot be in the future',
      needs('admissionDate'),
    ),
  );
  if (!errors.dateOfBirth && !errors.admissionDate && v.dateOfBirth) {
    const day = v.admissionDate || today;
    const age = ageOn(v.dateOfBirth, day);
    if (age < MIN_AGE || age > MAX_AGE) {
      put(
        'dateOfBirth',
        `The student was ${
          age < 1 ? 'less than a year' : `${age} year${age === 1 ? '' : 's'}`
        } old on the admission date (${day
          .split('-')
          .reverse()
          .join(
            '-',
          )}); a student must be ${MIN_AGE} to ${MAX_AGE} years old then. Fix the date of birth or the admission date`,
      );
    }
  }

  if (!v.classId) {
    put('classId', 'Choose the class');
  } else if (options.hasSections && !v.sectionId) {
    put('sectionId', 'Choose the section');
  }
  if (v.rollNumber.trim()) {
    const roll = Number(v.rollNumber);
    if (!Number.isInteger(roll) || roll < 1 || roll > 999999999999) {
      put('rollNumber', 'The roll number must be a whole number of up to 12 digits');
    }
  }

  if (v.busOn && !v.busRouteId) {
    put('busRouteId', 'Choose the route');
  }

  const mobiles = new Set<string>();
  const parents = new Set<string>();
  // A place for a parent with nothing typed in it is no parent (it is not sent), unless the school needs a parent.
  const unused = (g: Draft) => !needs('guardianName') && isBlankGuardian(g);
  const used = v.guardians.filter(g => !unused(g));
  const primaryOne = used.find(g => g.isPrimary) ?? used[0];
  v.guardians.forEach((g, i) => {
    if (unused(g)) {
      return;
    }
    const at = (f: string) => `guardians.${i}.${f}`;
    if (g.relation === 'Father' || g.relation === 'Mother') {
      if (parents.has(g.relation)) {
        put(
          at('relation'),
          `A child has only one ${g.relation.toLowerCase()}: choose Guardian or Other for this one`,
        );
      }
      parents.add(g.relation);
    }
    if (g.mobile) {
      if (!isMobile(g.mobile)) {
        put(
          at('mobile'),
          'Enter a 10-digit mobile number starting with 6, 7, 8 or 9',
        );
      } else if (mobiles.has(g.mobile)) {
        put(at('mobile'), 'Two guardians cannot have the same mobile number');
      }
      mobiles.add(g.mobile);
    } else if (g === primaryOne && needs('guardianMobile')) {
      put(at('mobile'), 'Enter the mobile number');
    }
    if (!g.relation) {
      put(at('relation'), 'Choose the relation');
    }
    if (g.match?.children.length && !answeredElsewhere(v.guardians, i)) {
      if (g.sibling !== true) {
        put(at('mobile'), g.sibling === false ? numberTaken(g.match) : 'Say whether the two children are related');
      } else if (!g.familyRelation?.trim()) {
        put(at('familyRelation'), 'Choose the relation');
      }
    }
    if (g.match && !ownDetails(v.guardians, i)) {
      return;
    }
    put(at('name'), nameProblem(g.name, "guardian's name", 80, 2));
    if (g.alternateMobile) {
      if (!isMobile(g.alternateMobile)) {
        put(
          at('alternateMobile'),
          'Enter a 10-digit mobile number starting with 6, 7, 8 or 9',
        );
      } else if (g.alternateMobile === g.mobile) {
        put(
          at('alternateMobile'),
          'The alternate number must differ from the mobile number',
        );
      }
    }
    if (g.email.trim() && !isEmail(g.email)) {
      put(at('email'), 'Enter a valid email address');
    }
    put(at('occupation'), textProblem(g.occupation, 'occupation', 60));
    if (needs('guardianOccupation') && !tidy(g.occupation)) {
      put(at('occupation'), NEED.guardianOccupation);
    }
  });
  if (needs('secondParent') && used.length > 0) {
    const relations = new Set(used.map(g => g.relation));
    if (!relations.has('Father') || !relations.has('Mother')) {
      put('guardians', NEED.secondParent);
    }
  }

  const a = v.address;
  if (tidy(a.line1) && tidy(a.line1).length < 3) {
    put('address.line1', 'Enter the street address');
  }
  put('address.line1', textProblem(a.line1, 'address', 200));
  put('address.line2', textProblem(a.line2, 'area or landmark', 200));
  if (tidy(a.city) && tidy(a.city).length < 2) {
    put('address.city', 'Enter the city');
  }
  put('address.city', textProblem(a.city, 'city', 80));
  if (a.pincode.trim() && !/^\d{6}$/.test(a.pincode.trim())) {
    put('address.pincode', 'PIN code is 6 digits');
  }

  const p = v.previousSchool;
  if (
    (!tidy(p.name) && (tidy(p.lastClass) || tidy(p.tcNumber) || p.tcDate)) ||
    (tidy(p.name) && tidy(p.name).length < 2)
  ) {
    put('previousSchool.name', "Enter the previous school's name");
  }
  put('previousSchool.name', textProblem(p.name, 'school name', 150));
  put('previousSchool.lastClass', textProblem(p.lastClass, 'class', 40));
  put('previousSchool.tcNumber', textProblem(p.tcNumber, 'TC number', 40));
  put(
    'previousSchool.tcDate',
    dayProblem(
      p.tcDate,
      'TC date',
      today,
      'The TC date cannot be in the future',
      false,
    ),
  );

  for (const key of RECORD_KEYS) {
    if (tidy(v[key])) {
      put(key, RECORD_CHECKS[key]?.(v[key]));
    }
  }

  for (const key of Object.keys(NEED)) {
    if (
      !needs(key) ||
      key === 'guardianOccupation' ||
      key === 'secondParent' ||
      key === 'guardianName' ||
      key === 'guardianMobile' ||
      key === 'admissionDate' ||
      // No school bus, no pickup or drop to ask (as on the server).
      ((key === 'transportRoute' || key === 'transportStop') && !v.busOn)
    ) {
      continue;
    }
    const path = PATH_OF[key] ?? key;
    const value = path
      .split('.')
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown> | undefined)?.[part],
        v,
      );
    if (typeof value === 'string' && !tidy(value)) {
      put(path, NEED[key]);
    }
  }

  for (const f of options.custom) {
    if (f.type === 'yesNo') {
      continue;
    }
    const text = tidy(String(v.custom[f.key] ?? ''));
    if (text) {
      put(`custom.${f.key}`, customProblem(f, text));
    } else if (f.mode === 'required') {
      put(`custom.${f.key}`, customNeed(f));
    }
  }
  return errors;
}

// ---------------------------------------------------------------------------------------------------------------------------
// What is sent.
// ---------------------------------------------------------------------------------------------------------------------------

const orUndefined = (t: string) => tidy(t) || undefined;

export interface Flags {
  allowOverCapacity: boolean;
  confirmNotDuplicate: boolean;
  raiseSeatsTo?: number;
}

/** POST /students: the form as one admission. A parent the school has is sent by their id and kept as they are. */
export function toAdmission(
  v: Values,
  flags: Flags,
  custom: CustomFieldDef[],
): Record<string, unknown> {
  const answers: Record<string, string | number | boolean> = {};
  for (const f of custom) {
    const value = v.custom[f.key];
    if (f.type === 'yesNo') {
      if (value === true) {
        answers[f.key] = true;
      }
      continue;
    }
    const text = tidy(String(value ?? ''));
    if (text) {
      answers[f.key] = f.type === 'number' ? Number(text) : text;
    }
  }
  const a = v.address;
  const address = {
    line1: orUndefined(a.line1),
    line2: orUndefined(a.line2),
    city: orUndefined(a.city),
    state: a.state || undefined,
    pincode: orUndefined(a.pincode),
  };
  const p = v.previousSchool;
  const previous =
    tidy(p.name) || tidy(p.lastClass) || tidy(p.tcNumber) || p.tcDate
      ? {
          name: orUndefined(p.name),
          lastClass: orUndefined(p.lastClass),
          tcNumber: orUndefined(p.tcNumber),
          tcDate: p.tcDate || undefined,
        }
      : undefined;
  const records = Object.fromEntries(
    RECORD_KEYS.flatMap(k => (tidy(v[k]) ? [[k, tidy(v[k])]] : [])),
  );
  return {
    ...(Object.keys(answers).length > 0 ? { custom: answers } : {}),
    firstName: v.firstName,
    lastName: v.lastName,
    gender: v.gender || undefined,
    dateOfBirth: v.dateOfBirth || undefined,
    admissionDate: v.admissionDate || undefined,
    address: Object.values(address).some(Boolean) ? address : undefined,
    bloodGroup: v.bloodGroup || undefined,
    category: v.category || undefined,
    previousSchool: previous,
    ...records,
    ...(v.rteSeat ? { rteSeat: true } : {}),
    ...(v.bpl ? { bpl: true } : {}),
    ...(v.hosteler ? { hosteler: true } : {}),
    ...(v.tuitionOnly ? { tuitionOnly: true } : {}),
    ...(v.busOn && v.busRouteId ? { busRouteId: v.busRouteId } : {}),
    classId: v.classId,
    sectionId: v.sectionId || null,
    rollNumber: v.rollNumber.trim() ? Number(v.rollNumber) : undefined,
    studentType: v.studentType,
    familyRelation: v.guardians.find(g => g.match && g.sibling && g.familyRelation?.trim())?.familyRelation?.trim(),
    // A place for a parent with nothing typed in it is no parent; with none marked, the first of the others is the primary one.
    guardians: v.guardians
      .map((g, i) => ({ g, i }))
      .filter(({ g }) => !isBlankGuardian(g))
      .map(({ g, i }, n, kept) => {
      const base = {
        relation: g.relation,
        isPrimary: g.isPrimary || (n === 0 && !kept.some(k => k.g.isPrimary)),
        mobile: g.mobile || undefined,
      };
      const typed = {
        name: g.name,
        alternateMobile: g.alternateMobile || undefined,
        email: orUndefined(g.email),
        occupation: orUndefined(g.occupation),
      };
      if (g.match) {
        // A relative's child keeps its own parent details: sent as typed, the server saves only what differs from the shared parent.
        if (ownDetails(v.guardians, i)) {
          return { ...base, guardianId: g.match.id, updateDetails: false, ...typed };
        }
        return {
          ...base,
          guardianId: g.match.id,
          updateDetails: false,
          name: g.match.name,
        };
      }
      return { ...base, ...typed };
    }),
    ...flags,
  };
}
