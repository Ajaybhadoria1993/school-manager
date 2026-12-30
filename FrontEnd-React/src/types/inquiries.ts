export type InquiryStatus = "new" | "follow_up" | "visited" | "admitted" | "not_interested";
export type InquirySource = "walk_in" | "phone" | "website" | "referral" | "social_media" | "newspaper" | "other";
export type InquiryGender = "male" | "female" | "other";

/** An inquiry as a list row. */
export interface InquirySummary {
  id: string;
  number: string;
  parentName: string;
  mobile: string;
  /** The children's names as one line ("Aarav, Anaya") and their classes in the same order. */
  childName: string;
  className: string | null;
  /** Each child the family asked about (2026-12-29: one inquiry, up to 5 children), and whether they are admitted. */
  children: { id: string; name: string; className: string | null; admitted: boolean }[];
  session: string | null;
  source: InquirySource;
  sourceLabel: string;
  status: InquiryStatus;
  statusLabel: string;
  nextFollowUp: string | null;
  overdue: boolean;
  followUpCount: number;
  lastTalk: { at: string; note: string } | null;
  createdAt: string;
}

export interface InquiryFollowUp {
  id: string;
  at: string;
  by: string;
  note: string;
  status: InquiryStatus;
  statusLabel: string;
}

/** The children of a family's number who already study in the school (a brother or a sister): name and class. */
export interface InquiryFamilyHere {
  children: { name: string; className: string | null }[];
}

/** One child on an inquiry, admitted on their own. */
export interface InquiryChild {
  id: string;
  name: string;
  dob: string | null;
  gender: InquiryGender | null;
  classId: string | null;
  className: string | null;
  previousSchool: string | null;
  admittedStudentId: string | null;
}

/** The parents and the address of a child of the inquiry who was admitted: the next child's admission starts with them. */
export interface InquiryFamily {
  name: string;
  guardians: { mobile: string; relation: string; isPrimary: boolean }[];
  address: { line1: string | null; line2: string | null; city: string | null; state: string | null; pincode: string | null };
}

export interface Inquiry extends Omit<InquirySummary, "children"> {
  email: string | null;
  children: InquiryChild[];
  family: InquiryFamily | null;
  notes: string | null;
  createdBy: string;
  followUps: InquiryFollowUp[];
}

/** The tabs of the Inquiries page: the families who asked about admission, and the people who came (2026-12-08). */
export type InquiryKind = "student" | "teacher" | "staff" | "other";
export type PersonKind = Exclude<InquiryKind, "student">;
export type InquiryKindCounts = Record<InquiryKind, number>;

export interface InquiryCounts {
  /** How many of each kind: the numbers on the page's tabs. */
  kinds: InquiryKindCounts;
  all: number;
  open: number;
  dueToday: number;
  overdue: number;
  byStatus: Record<InquiryStatus, number>;
}

export interface InquiryList {
  items: InquirySummary[];
  total: number;
  page: number;
  hasMore: boolean;
  counts: InquiryCounts;
}

export interface InquiryQuery {
  status?: InquiryStatus | "open";
  due?: "today" | "overdue" | "upcoming";
  search?: string;
  /** The days they came on: both or neither. */
  from?: string;
  to?: string;
  page?: number;
}

/** One child as the form sends them: a box left empty is "". `id` for a child the inquiry already has. */
export interface InquiryChildBody {
  id?: string;
  name: string;
  dob: string;
  gender: InquiryGender | "";
  classId: string;
  className: string;
  previousSchool: string;
}

/** What the form sends: a box left empty is "". */
export interface InquiryBody {
  parentName: string;
  mobile: string;
  email: string;
  children: InquiryChildBody[];
  session: string;
  source: InquirySource;
  notes: string;
  nextFollowUp: string;
}

export interface FollowUpBody {
  note: string;
  status?: InquiryStatus;
  nextFollowUp?: string | null;
}

/** A teacher or a staff member who came looking for work, or anyone who came for something else. */
export interface PersonInquiry {
  id: string;
  kind: PersonKind;
  name: string;
  mobile: string;
  email: string | null;
  /** What they came for: the subject, the work, the reason. */
  wants: string | null;
  notes: string | null;
  resume: { name: string; size: number; uploadedAt: string } | null;
  createdBy: string;
  createdAt: string;
}

export interface PersonInquiryList {
  items: PersonInquiry[];
  total: number;
  page: number;
  hasMore: boolean;
  counts: InquiryKindCounts;
}

/** What the form sends: a box left empty is "". */
export interface PersonBody {
  kind: PersonKind;
  name: string;
  mobile: string;
  email: string;
  wants: string;
  notes: string;
}
