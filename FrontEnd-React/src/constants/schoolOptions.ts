import type { BoardEntry } from "../types";

/** Choices in the onboarding form. These must match backend/src/main/tenants/constants.ts (the server validates). */
export const SCHOOL_TYPES = ["Private", "Government", "Government Aided", "Trust / Society", "Other"] as const;
export const BOARDS = ["CBSE", "ICSE", "State Board", "IB", "Other"] as const;
/** Choosing this board asks which state board. */
export const STATE_BOARD_CHOICE = "State Board";
/** The most boards one school can list. */
export const MAX_BOARDS = 6;
export const STATE_BOARDS = [
  "Andhra Pradesh Board",
  "Assam Board",
  "Bihar Board",
  "Chhattisgarh Board",
  "Goa Board",
  "Gujarat Board",
  "Haryana Board",
  "Himachal Pradesh Board",
  "Jammu & Kashmir Board",
  "Jharkhand Board",
  "Karnataka Board",
  "Kerala Board",
  "M.P. Board",
  "Maharashtra Board",
  "Odisha Board",
  "Punjab Board",
  "Rajasthan Board",
  "Tamil Nadu Board",
  "Telangana Board",
  "U.P. Board",
  "Uttarakhand Board",
  "West Bengal Board",
  "Other state board",
] as const;
/** The 28 states and 8 union territories, for the address form. */
export const STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;
/** Choosing "Other" for the board asks the school to write it in. */
export const OTHER_CHOICE = "Other";
/** What the person registering says they are: the ones who run a school, the highest first (2026-12-14, the owner). */
export const DESIGNATIONS = ["Owner", "Chairman", "Director", "Principal", "Vice Principal"] as const;
export const MEDIUMS = ["English", "Hindi", "Regional"] as const;
/** The streams of Class 11 and 12 that are suggested: each one a medium runs is a class of its own ("Class 11 Science"). A school adds others. */
export const SENIOR_STREAMS = ["Science", "Maths", "Biology", "Commerce", "Arts", "Agriculture", "Home Science"] as const;
/** The subjects a combination is made with ("Commerce + Computer"); the school can type any other name. */
export const STREAM_SUBJECTS = ["Maths", "Biology", "Computer", "IP", "Economics", "Physical Edu", "Psychology", "Hindi"] as const;
/** A medium can run up to this many streams, and a stream's name is up to this long (the server checks the same). */
export const MAX_SENIOR_STREAMS = 12;
export const MAX_STREAM_NAME = 30;
export const CLASS_LEVELS = [
  "Pre-Nursery",
  "Nursery",
  "LKG",
  "UKG",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
] as const;
export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const STEP_TITLES = ["School details", "Academic year", "About you", "Review and submit"] as const;

/** The stepper above the form: the four things to fill in, then the platform team's check. */
export const STEPPER_LABELS = ["School Details", "Academic Year", "Your Profile", "Review & Submit", "Verification"] as const;


/** The headline in the side panel changes with the step, like a guide walking you through. */
export const STAGE_COPY = [
  { lead: "Let's set up", accent: "your school", text: "Tell us what it is, where it is and how to reach it. Your address and contact details help us verify that the school is real." },
  { lead: "Pick the session", accent: "and the boards", text: "The academic year, which boards the school follows and in which medium, which classes it runs and when school is on." },
  { lead: "Tell us about", accent: "yourself", text: "Who is registering the school, and how our team can reach you." },
  { lead: "You're almost", accent: "there", text: "Check everything once, then send it to our team for approval." },
  { lead: "We're reviewing", accent: "your school", text: "A person on our team checks every school. Your dashboard opens as soon as it is approved." },
] as const;

/** What to call a board: a state board goes by its own name ("M.P. Board"), an "Other" board by what the school wrote. */
export function boardLabel(entry: Pick<BoardEntry, "board" | "stateBoard" | "otherBoard">): string {
  if (entry.board === STATE_BOARD_CHOICE && entry.stateBoard) return entry.stateBoard;
  if (entry.board === OTHER_CHOICE && entry.otherBoard) return entry.otherBoard;
  return entry.board;
}

/** "CBSE (English); M.P. Board (English, Hindi)": every board with the medium(s) it is taught in. */
export function formatBoards(entries: readonly BoardEntry[]): string {
  return entries.map((entry) => `${boardLabel(entry)} (${entry.mediums.join(", ")})`).join("; ");
}

/** "Nursery to 12", or just "5" for a school that runs one class; "" until both ends are chosen. */
export function formatClassRange(from: string | null, to: string | null): string {
  if (!from || !to) return "";
  return from === to ? from : `${from} to ${to}`;
}

/** "CBSE: 2130456; M.P. Board: MP/1234": the boards that have an affiliation number, "" when none do. */
export function formatAffiliations(entries: readonly BoardEntry[]): string {
  return entries
    .filter((entry) => entry.affiliationNumber)
    .map((entry) => `${boardLabel(entry)}: ${entry.affiliationNumber}`)
    .join("; ");
}

/** A person's role as they gave it: the listed one, or what they wrote in for "Other". */
export function designationLabel(designation: string | null, other: string): string {
  return designation === OTHER_CHOICE && other ? other : (designation ?? "");
}

/** "+91 98765 43210" from the ten digits we keep; anything else (an older entry) is shown as it was typed. */
export function formatPhone(national: string): string {
  return /^\d{10}$/.test(national) ? `+91 ${national.slice(0, 5)} ${national.slice(5)}` : national;
}
