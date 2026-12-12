export type InquiryStatus = "new" | "follow_up" | "visited" | "admitted" | "not_interested";
export type InquirySource = "walk_in" | "phone" | "website" | "referral" | "social_media" | "newspaper" | "other";
export type InquiryGender = "male" | "female" | "other";

/** An inquiry as a list row. */
export interface InquirySummary {
  id: string;
  number: string;
  parentName: string;
  mobile: string;
  childName: string;
  className: string | null;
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

export interface Inquiry extends InquirySummary {
  email: string | null;
  childDob: string | null;
  childGender: InquiryGender | null;
  classId: string | null;
  previousSchool: string | null;
  notes: string | null;
  admittedStudentId: string | null;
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

/** What the form sends: a box left empty is "". */
export interface InquiryBody {
  parentName: string;
  mobile: string;
  email: string;
  childName: string;
  childDob: string;
  childGender: InquiryGender | "";
  classId: string;
  className: string;
  session: string;
  previousSchool: string;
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
