import type { InquiryGender, InquirySource, InquiryStatus, PersonKind } from "../types";

export const INQUIRY_STATUS_OPTIONS: { value: InquiryStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "follow_up", label: "Follow-up" },
  { value: "visited", label: "Visited" },
  { value: "admitted", label: "Admitted" },
  { value: "not_interested", label: "Not interested" },
];

export const INQUIRY_SOURCE_OPTIONS: { value: InquirySource; label: string }[] = [
  { value: "walk_in", label: "Walk-in" },
  { value: "phone", label: "Phone call" },
  { value: "website", label: "Website" },
  { value: "referral", label: "Referral" },
  { value: "social_media", label: "Social media" },
  { value: "newspaper", label: "Newspaper / hoarding" },
  { value: "other", label: "Other" },
];

export const INQUIRY_GENDER_OPTIONS: { value: InquiryGender; label: string }[] = [
  { value: "male", label: "Boy" },
  { value: "female", label: "Girl" },
  { value: "other", label: "Other" },
];

export const INQUIRY_TONE: Record<InquiryStatus, "info" | "warning" | "primary" | "success" | "neutral"> = {
  new: "info",
  follow_up: "warning",
  visited: "primary",
  admitted: "success",
  not_interested: "neutral",
};

/** Still being worked on: only then may the family be thanked on WhatsApp, or the child admitted. */
export const isOpenInquiry = (status: InquiryStatus) => status !== "admitted" && status !== "not_interested";

/** The words the server uses for a mobile that is not one (the form says them before anything is sent). */
export const INQUIRY_MOBILE_MESSAGE = "Enter a 10-digit mobile number starting with 6, 7, 8 or 9";

/** The words of each kind of person who came (the Inquiries page's Teacher, Staff and Others tabs). */
export const PERSON_KIND_TEXT: Record<PersonKind, { tab: string; title: string; wants: string; wantsExample: string; empty: string }> = {
  teacher: { tab: "Teacher", title: "New teacher inquiry", wants: "Subject", wantsExample: "Mathematics", empty: "No teacher has come yet" },
  staff: { tab: "Staff", title: "New staff inquiry", wants: "Work", wantsExample: "Driver", empty: "Nobody has come for a staff job yet" },
  other: { tab: "Others", title: "New inquiry", wants: "Came for", wantsExample: "Selling books", empty: "Nobody else has come yet" },
};

/** One family's inquiry names up to this many children (2026-12-29, the server's MAX_CHILDREN). */
export const INQUIRY_MAX_CHILDREN = 5;
