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

export interface InquiryCounts {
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
