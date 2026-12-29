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

/** "Thank you for ... our school": what the family did, for their WhatsApp message (docs/whatsapp.md). */
export const howTheyCame = (source: InquirySource) => (source === "walk_in" ? "visiting" : source === "phone" ? "calling" : "contacting");

export const MAX_NAME = 80;
export const MAX_NOTE = 500;
export const MAX_SHORT = 80;
/** A follow-up is a note each time the school talked to the family; an inquiry keeps this many. */
export const MAX_FOLLOW_UPS = 200;
/** One family's inquiry may be about several children (2026-12-29, the owner: "1 s jda bacche h unh ki deatils bhi"): at most this many. */
export const MAX_CHILDREN = 5;

/**
 * Inquiries of people who are not families (2026-12-08, the owner): a teacher or a staff member who came looking for work, or anyone who came for
 * something else. The desk keeps who they are and what they came for, with a resume if they left one, so the school can call them later.
 */
export const PERSON_KINDS = ["teacher", "staff", "other"] as const;
export type PersonKind = (typeof PERSON_KINDS)[number];
/** What a person came for, as their WhatsApp message names it: "Teacher's job (Maths)", "Staff job", "Meeting the principal". */
export function cameFor(kind: PersonKind, wants: string | null): string {
  if (kind === "other") return wants || "General inquiry";
  const job = kind === "teacher" ? "Teacher's job" : "Staff job";
  return wants ? `${job} (${wants})` : job;
}
/** The tabs of the Inquiries page: the families ("student") and the three kinds of people. */
export const INQUIRY_KINDS = ["student", ...PERSON_KINDS] as const;
export type InquiryKind = (typeof INQUIRY_KINDS)[number];
