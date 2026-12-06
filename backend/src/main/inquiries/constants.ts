/**
 * Admission inquiries (2026-12-06, docs/inquiries.md): a parent comes, calls or writes to ask about admission. The receptionist writes down what matters
 * so the school can ring back, and the admin sees every inquiry. When the child is admitted the inquiry points at the student.
 */

export const INQUIRY_STATUSES = ["new", "follow_up", "visited", "admitted", "not_interested"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];
export const INQUIRY_STATUS_LABEL: Record<InquiryStatus, string> = {
  new: "New",
  follow_up: "Follow-up",
  visited: "Visited",
  admitted: "Admitted",
  not_interested: "Not interested",
};
/** An inquiry that is still being worked on (it has a follow-up to make). */
export const OPEN_STATUSES: readonly InquiryStatus[] = ["new", "follow_up", "visited"];

export const INQUIRY_SOURCES = ["walk_in", "phone", "website", "referral", "social_media", "newspaper", "other"] as const;
export type InquirySource = (typeof INQUIRY_SOURCES)[number];
export const INQUIRY_SOURCE_LABEL: Record<InquirySource, string> = {
  walk_in: "Walk-in",
  phone: "Phone call",
  website: "Website",
  referral: "Referral",
  social_media: "Social media",
  newspaper: "Newspaper / hoarding",
  other: "Other",
};

export const MAX_NAME = 80;
export const MAX_NOTE = 500;
export const MAX_SHORT = 80;
/** A follow-up is a note each time the school talked to the family; an inquiry keeps this many. */
export const MAX_FOLLOW_UPS = 200;
