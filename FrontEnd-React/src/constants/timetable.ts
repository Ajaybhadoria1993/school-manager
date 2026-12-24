import type { UserRole } from "../types";

/**
 * Who may set the timings and make the timetables (the server's TIMETABLE_WRITERS, backend/src/main/timetable/constants.ts): the school
 * admin and the principal. A teacher only looks, at what is published.
 */
export const TIMETABLE_WRITERS: readonly UserRole[] = ["school_admin", "principal"];

/** The weekdays as the timetable numbers them: 1 = Monday ... 7 = Sunday. */
export const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const DAY_SHORT = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** The usual subjects of an Indian school, to add in one click (the server gives each its category: PE, Art, Music... are activities). */
export const SUBJECT_PRESETS = [
  "English",
  "Hindi",
  "Mathematics",
  "Science",
  "Social Science",
  "EVS",
  "Computer Science",
  "Sanskrit",
  "General Knowledge",
  "Moral Science",
  "Physics",
  "Chemistry",
  "Biology",
  "History",
  "Geography",
  "Economics",
  "Accountancy",
  "Business Studies",
  "Physical Education",
  "Art & Craft",
  "Music",
  "Dance",
  "Library",
  "Yoga",
  "Games",
  "Value Education",
] as const;

/** The limits the server holds (the screens say the same words before anything is sent). */
export const MAX_PERIODS = 10;
export const MIN_PERIOD_MINUTES = 10;
// 2026-12-23 (owner, "real world"): a period is an hour at most and a lunch 40 minutes at most, on every screen and at the server.
export const MAX_PERIOD_MINUTES = 60;
export const MAX_LUNCH_MINUTES = 40;
export const MAX_BREAK_MINUTES = 60;
export const MAX_PERIODS_PER_WEEK = 20;
/** Teachers after the main one (priority 2, 3...) a subject of a class can have; the server refuses more. */
export const MAX_BACKUP_TEACHERS = 4;
export const MAX_SAME_SUBJECT_PER_DAY = 2;
export const TIME_MESSAGE = "Enter a time like 8:30 AM";

/** What a subject looks like in the grid: a soft colour per subject, in a fixed order, so a subject keeps its colour as the page changes. */
/**
 * The solid colour of each of SUBJECT_COLORS, in the same order (2026-11-22, the reference pictures): the dot of a subject in "Subjects this week"
 * and the bar at the left of its lessons in the week.
 */
export const SUBJECT_ACCENTS = [
  { dot: "bg-blue-500", bar: "border-l-blue-500" },
  { dot: "bg-emerald-500", bar: "border-l-emerald-500" },
  { dot: "bg-amber-500", bar: "border-l-amber-500" },
  { dot: "bg-rose-500", bar: "border-l-rose-500" },
  { dot: "bg-violet-500", bar: "border-l-violet-500" },
  { dot: "bg-cyan-500", bar: "border-l-cyan-500" },
  { dot: "bg-orange-500", bar: "border-l-orange-500" },
  { dot: "bg-lime-500", bar: "border-l-lime-500" },
  { dot: "bg-fuchsia-500", bar: "border-l-fuchsia-500" },
  { dot: "bg-teal-500", bar: "border-l-teal-500" },
] as const;

export const SUBJECT_COLORS = [
  "bg-blue-100 text-blue-900 border-blue-200",
  "bg-emerald-100 text-emerald-900 border-emerald-200",
  "bg-amber-100 text-amber-900 border-amber-200",
  "bg-rose-100 text-rose-900 border-rose-200",
  "bg-violet-100 text-violet-900 border-violet-200",
  "bg-cyan-100 text-cyan-900 border-cyan-200",
  "bg-orange-100 text-orange-900 border-orange-200",
  "bg-lime-100 text-lime-900 border-lime-200",
  "bg-fuchsia-100 text-fuchsia-900 border-fuchsia-200",
  "bg-teal-100 text-teal-900 border-teal-200",
] as const;

/**
 * What a special day usually is (2026-11-23, user: "What is the day par dropdown do, special jo bhi days hote hain, aur Other jisse alag likh paun"):
 * the list of the Special day window; "Other" opens a box to type another name.
 */
export const SPECIAL_DAY_TITLES = ["PTM", "Half day", "Annual day", "Sports day", "Independence Day", "Republic Day", "Exam day", "Picnic / Trip", "Festival celebration", "Early closing"] as const;
export const OTHER_SPECIAL_DAY = "Other";
/** The longest words and the most money of a special day (the server keeps to the same). */
export const MAX_PROGRAM_NAME = 60;
export const MAX_SPECIAL_NOTE = 300;
