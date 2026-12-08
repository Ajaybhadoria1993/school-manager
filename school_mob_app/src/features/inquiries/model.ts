/**
 * Add inquiry on the phone (2026-12-07, owner: "itne bhi inquiries daal sakta hu"): a family that came, rang or wrote about admission. The same
 * boxes and checks as the website's New inquiry (FrontEnd-React/src/components/inquiries/InquiryDialog.tsx); the server has the last word.
 * The school admin and the principal only read inquiries.
 */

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

export const todayInIndia = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** What is wrong, by box, in the server's words. */
export function check(v: InquiryValues, today = todayInIndia()): InquiryProblems {
  const problems: InquiryProblems = {};
  if (!v.parentName.trim()) {
    problems.parentName = "Write the parent's name";
  }
  if (!/^[6-9]\d{9}$/.test(v.mobile)) {
    problems.mobile = 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9';
  }
  if (!v.childName.trim()) {
    problems.childName = "Write the child's name";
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
    const text = key === 'email' ? value.trim().toLowerCase() : value.trim();
    if (text) {
      out[key] = text;
    }
  }
  return out;
}

export const keyOfPath = (path: string): keyof InquiryValues | null =>
  path in emptyInquiry() ? (path as keyof InquiryValues) : null;
