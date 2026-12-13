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

export interface InquiryValues {
  parentName: string;
  mobile: string;
  email: string;
  childName: string;
  childDob: string;
  childGender: string;
  classId: string;
  session: string;
  previousSchool: string;
  source: string;
  notes: string;
  nextFollowUp: string;
}

export type InquiryProblems = Partial<Record<keyof InquiryValues, string>>;

export const emptyInquiry = (): InquiryValues => ({
  parentName: '',
  mobile: '',
  email: '',
  childName: '',
  childDob: '',
  childGender: '',
  classId: '',
  session: '',
  previousSchool: '',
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
  if (!v.childName.trim()) {
    problems.childName = "Write the child's name";
  } else if (!isPersonName(v.childName)) {
    problems.childName = nameLettersMessage("child's name");
  }
  if (v.email.trim() && !isEmail(v.email)) {
    problems.email = 'Enter a valid email';
  }
  if (v.childDob && v.childDob >= today) {
    problems.childDob = 'The date of birth must be before today';
  }
  if (v.nextFollowUp && v.nextFollowUp < today) {
    problems.nextFollowUp = 'The follow-up day cannot be before today';
  }
  return problems;
}

/** What is sent (POST /inquiries): an empty box is left out. */
export function toInput(v: InquiryValues): Record<string, string> {
  const out: Record<string, string> = {};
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

export const keyOfPath = (path: string): keyof InquiryValues | null =>
  path in emptyInquiry() ? (path as keyof InquiryValues) : null;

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
