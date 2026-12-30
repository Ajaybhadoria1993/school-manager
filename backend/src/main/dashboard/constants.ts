import type { UserRole } from "../users/models/User";

/** Who sees the school's home page numbers: the people who run the school (a teacher or a parent has their own home). */
export const DASHBOARD_READERS = ["school_admin", "principal", "accountant"] as const satisfies readonly UserRole[];

/** How many months of admissions the page draws, this month included. */
export const ADMISSION_MONTHS = 6;
/** "Coming up" looks this many days ahead, and shows at most this many lines. */
export const UPCOMING_DAYS = 30;
export const UPCOMING_LINES = 5;
/** So many days before the year ends, the home page says every day that no promotion list is approved yet. */
export const PROMOTION_DUE_DAYS = 45;
/** The classes with the most absences the home page names, at most. */
export const ABSENT_CLASSES = 5;

/** "Where the money went" on the home page names at most this many lines (the rest is one "Others" line). */
export const TOP_HEADS = 6;
/** The permission that shows each part of the office on the home page: the same as the page it comes from. */
export const OFFICE_KEYS = {
  money: "accounts.reports",
  inquiries: "inquiries.view",
} as const;

/**
 * The receptionist's home (2026-12-07, owner: "reception ke dashboard me batao kaun se bachche aaye, teacher staff sab ka dikhe"): each part by
 * the permission of the page it comes from. The route lets in anyone with one of the first four.
 */
export const RECEPTION_KEYS = {
  students: "attendance.view",
  teachers: "attendance.teachers",
  staff: "attendance.staff",
  inquiries: "inquiries.view",
  fees: "fees.collect",
  calendar: "calendar.view",
} as const;
/** The absent children and the follow-ups the desk lists at most (the counts are always whole). */
export const RECEPTION_LINES = 100;
