/**
 * Add inquiry on the phone (2026-12-07, owner: "itne bhi inquiries daal sakta hu"): a family that came, rang or wrote about admission. The same
 * boxes and checks as the website's New inquiry (FrontEnd-React/src/components/inquiries/InquiryDialog.tsx); the server has the last word.
 * The school admin and the principal only read inquiries.
 */
import { nationalNumber } from '@/features/teachers/add/model';
import { isPersonName, nameLettersMessage } from '@/shared/rules/personName';

export const SOURCES = [
  { id: 'walk_in', label: 'Walk-in' },
  { id: 'phone', label: 'Phone call' },
  { id: 'website', label: 'Website' },
  { id: 'referral', label: 'Referral' },
  { id: 'social_media', label: 'Social media' },
  { id: 'newspaper', label: 'Newspaper / hoarding' },
  { id: 'other', label: 'Other' },
];

export const CHILD_GENDERS = [
  { id: 'male', label: 'Boy' },
  { id: 'female', label: 'Girl' },
  { id: 'other', label: 'Other' },
];

/** One child the family asks about (2026-12-29, the owner: a parent with more than one child writes them all in one inquiry). */
export interface ChildValues {
  /** Keeps a child's boxes in place when one before them is taken off. */
  key: string;
  /** For a child the inquiry already has. */
  id?: string;
  name: string;
  dob: string;
  gender: string;
  classId: string;
  previousSchool: string;
  /** Admitted already: they stay on the inquiry. */
  admitted?: boolean;
}

/** An inquiry names at most this many children (the server's MAX_CHILDREN). */
export const MAX_CHILDREN = 5;

export interface InquiryValues {
  parentName: string;
  mobile: string;
  email: string;
  children: ChildValues[];
  session: string;
  source: string;
  notes: string;
  nextFollowUp: string;
}

/** A message by box: `parentName`, `mobile`, ... and `children.0.name` for the first child's name. */
export type InquiryProblems = Record<string, string>;

let childCount = 0;
export const emptyChild = (): ChildValues => ({
  key: `c${++childCount}`,
  name: '',
  dob: '',
  gender: '',
  classId: '',
  previousSchool: '',
});

export const emptyInquiry = (): InquiryValues => ({
  parentName: '',
  mobile: '',
  email: '',
  children: [emptyChild()],
  session: '',
  source: 'walk_in',
  notes: '',
  nextFollowUp: '',
});

export const todayInIndia = () =>
  new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** What is wrong, by box, in the server's words. */
export function check(
  v: InquiryValues,
  today = todayInIndia(),
): InquiryProblems {
  const problems: InquiryProblems = {};
  if (!v.parentName.trim()) {
    problems.parentName = "Write the parent's name";
  } else if (!isPersonName(v.parentName)) {
    problems.parentName = nameLettersMessage("parent's name");
  }
  if (!/^[6-9]\d{9}$/.test(nationalNumber(v.mobile))) {
    problems.mobile =
      'Enter a 10-digit mobile number starting with 6, 7, 8 or 9';
  }
  const seen = new Set<string>();
  v.children.forEach((c, i) => {
    const name = c.name.trim().toLowerCase();
    if (!name) {
      problems[`children.${i}.name`] = "Write the child's name";
    } else if (!isPersonName(c.name)) {
      problems[`children.${i}.name`] = nameLettersMessage("child's name");
    } else if (seen.has(name)) {
      problems[`children.${i}.name`] = 'Two children have the same name';
    }
    seen.add(name);
    if (c.dob && c.dob >= today) {
      problems[`children.${i}.dob`] = 'The date of birth must be before today';
    }
  });
  if (v.email.trim() && !isEmail(v.email)) {
    problems.email = 'Enter a valid email';
  }
  if (v.nextFollowUp && v.nextFollowUp < today) {
    problems.nextFollowUp = 'The follow-up day cannot be before today';
  }
  return problems;
}

/** A child as sent: an empty box is left out; a child the inquiry has keeps its id. */
export function childInput(c: ChildValues): Record<string, string> {
  const out: Record<string, string> = {};
  if (c.id) {
    out.id = c.id;
  }
  for (const key of ['name', 'dob', 'gender', 'classId', 'previousSchool'] as const) {
    const text = c[key].trim();
    if (text) {
      out[key] = text;
    }
  }
  return out;
}

export type InquiryInput = { [key: string]: string | Record<string, string>[] };

/** What is sent (POST /inquiries): an empty box is left out; the children go as a list. */
export function toInput(v: InquiryValues): InquiryInput {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(v)) {
    if (key === 'children') {
      continue;
    }
    // A mobile typed with spaces, +91 or a 0 in front is sent as its 10 digits.
    const raw = String(value);
    const text =
      key === 'email'
        ? raw.trim().toLowerCase()
        : key === 'mobile'
        ? nationalNumber(raw)
        : raw.trim();
    if (text) {
      out[key] = text;
    }
  }
  return { ...out, children: v.children.map(childInput) };
}

const CHILD_PATH = /^children\.\d+\.(name|dob|gender|classId|className|previousSchool)$/;
/** The box a server's message is about, by the path it names. */
export const keyOfPath = (path: string): string | null =>
  path === 'children' || CHILD_PATH.test(path) || (path in emptyInquiry() && path !== 'children')
    ? path
    : null;

/**
 * A teacher or a staff member who came looking for work, or anyone who came for something else (2026-12-08): the same boxes as the website's
 * window (FrontEnd-React/src/components/inquiries/PersonInquiryDialog.tsx). Only the name and the mobile number are needed; the resume
 * (optional) is picked from the phone's files (core/device/resume.ts).
 */
export type PersonKind = 'teacher' | 'staff' | 'other';
export const PERSON_TEXT: Record<
  PersonKind,
  { tab: string; title: string; wants: string; wantsExample: string }
> = {
  teacher: {
    tab: 'Teacher',
    title: 'Teacher inquiry',
    wants: 'Subject',
    wantsExample: 'Mathematics',
  },
  staff: {
    tab: 'Staff',
    title: 'Staff inquiry',
    wants: 'Work',
    wantsExample: 'Driver',
  },
  other: {
    tab: 'Others',
    title: 'Add inquiry',
    wants: 'Came for',
    wantsExample: 'Selling books',
  },
};
export const isPersonKind = (v: unknown): v is PersonKind =>
  v === 'teacher' || v === 'staff' || v === 'other';

export interface PersonValues {
  name: string;
  mobile: string;
  email: string;
  wants: string;
  notes: string;
}
export type PersonProblems = Partial<Record<keyof PersonValues, string>>;
export const emptyPerson = (): PersonValues => ({
  name: '',
  mobile: '',
  email: '',
  wants: '',
  notes: '',
});

export function checkPerson(v: PersonValues): PersonProblems {
  const problems: PersonProblems = {};
  if (!v.name.trim()) {
    problems.name = 'Write the name';
  } else if (!isPersonName(v.name)) {
    problems.name = nameLettersMessage('name');
  }
  if (!/^[6-9]\d{9}$/.test(nationalNumber(v.mobile))) {
    problems.mobile =
      'Enter a 10-digit mobile number starting with 6, 7, 8 or 9';
  }
  if (v.email.trim() && !isEmail(v.email)) {
    problems.email = 'Enter a valid email';
  }
  return problems;
}

/** What is sent (POST /inquiries/people): an empty box is left out. */
export function personInput(
  kind: PersonKind,
  v: PersonValues,
): Record<string, string> {
  const out: Record<string, string> = { kind };
  for (const [key, value] of Object.entries(v)) {
    // A mobile typed with spaces, +91 or a 0 in front is sent as its 10 digits.
    const text =
      key === 'email'
        ? value.trim().toLowerCase()
        : key === 'mobile'
        ? nationalNumber(value)
        : value.trim();
    if (text) {
      out[key] = text;
    }
  }
  return out;
}

export const personKeyOfPath = (path: string): keyof PersonValues | null =>
  path in emptyPerson() ? (path as keyof PersonValues) : null;
