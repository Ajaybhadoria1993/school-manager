import type { Gender, Relation, UserRole } from "../types";

/**
 * The Students module's lists and limits. They must match backend/src/main/students/constants.ts and its schemas: the server
 * checks everything again, these only let a screen say what is wrong before anything is sent.
 */

/** Who may admit and change students (the same one list as the server's STUDENT_WRITERS; a "reception" role joins later). */
export const STUDENT_WRITERS: readonly UserRole[] = ["school_admin", "principal"];


export const GENDERS: readonly Gender[] = ["Male", "Female", "Other"];
export const RELATIONS: readonly Relation[] = ["Father", "Mother", "Guardian", "Other"];
/** What Relation offers when the school needs both parents: a child has a father and a mother, nobody else is asked for. */
export const PARENT_RELATIONS: readonly Relation[] = ["Father", "Mother"];

/** What "Primary" means, in one line, on the primary parent's card (the form and the student's page; the app says the same). */
export const PRIMARY_MEANS = "Parent app login: the WhatsApp code comes to this number.";
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export const CATEGORIES = ["General", "OBC", "SC", "ST", "EWS", "Prefer not to say"] as const;

export const MAX_GUARDIANS = 4;
export const MIN_AGE = 2;
export const MAX_AGE = 25;
/** A roll number is a whole number of up to 12 digits (the server's MAX_ROLL_NUMBER). */
export const MAX_ROLL_DIGITS = 12;
export const MAX_ROLL_NUMBER = 10 ** MAX_ROLL_DIGITS - 1;

/** Rows per page of the student cards (three across on a wide screen). */
export const STUDENT_PAGE_SIZES = [12, 24, 48] as const;

/** The bulk upload: one file of up to 5 MB and 1000 students, checked and admitted 100 rows per request (the server's limits). */
export const MAX_IMPORT_FILE_MB = 5;
export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_ROWS_PER_REQUEST = 100;
/** Rows of the check and result tables shown at a time. */
export const IMPORT_ROWS_PER_PAGE = 50;

/**
 * Every message the admission and edit forms show, in the server's exact words (backend/src/main/students/schemas), so a mistake
 * reads the same whether the screen caught it first or the server did.
 */
/** The relations offered between two children of one number; any other word can be typed. */
export const FAMILY_RELATIONS = ["Brother", "Sister", "Cousin brother", "Cousin sister"] as const;

export const MESSAGES = {
  enter: (what: string) => `Enter the ${what}`,
  length: (what: string, max: number) => `The ${what} must be 2 to ${max} characters`,
  brackets: (what: string) => `The ${what} cannot contain < or >`,
  noLetter: (what: string) => `The ${what} must have at least one letter`,
  tooLong: (what: string, max: number) => `Keep the ${what} under ${max} characters`,
  chooseDay: (what: string) => `Choose the ${what}`,
  validDay: (what: string) => `Choose a valid ${what}`,
  gender: "Choose the gender",
  bornInFuture: "The date of birth cannot be in the future",
  admittedInFuture: "The admission date cannot be in the future",
  /** How old the student was on which day (the age counts from the ADMISSION date, not today), and which dates to fix. `day` is "2022-04-03". */
  age: (years: number, day: string) =>
    `The student was ${years < 1 ? "less than a year" : `${years} year${years === 1 ? "" : "s"}`} old on the admission date (${day.split("-").reverse().join("-")}); a student must be ${MIN_AGE} to ${MAX_AGE} years old then. Fix the date of birth or the admission date`,
  street: "Enter the street address",
  city: "Enter the city",
  state: "Choose the state",
  pincode: "PIN code is 6 digits",
  className: "Choose the class",
  section: "Choose the section",
  rollNumberNeeded: "Enter the roll number: every student needs one",
  rollNumber: `The roll number must be a whole number of up to ${MAX_ROLL_DIGITS} digits`,
  onePrimary: "Choose one primary guardian",
  relation: "Choose the relation",
  sibling: "Say whether the two children are related",
  familyRelation: "Choose the relation",
  mobileMissing: "Enter the mobile number",
  mobile: "Enter a 10-digit mobile number starting with 6, 7, 8 or 9",
  sameMobile: "Two guardians cannot have the same mobile number",
  alternateSame: "The alternate number must differ from the mobile number",
  email: "Enter a valid email address",
  previousSchool: "Enter the previous school's name",
  tcInFuture: "The TC date cannot be in the future",
  // An Aadhaar number is wrong only in its number of digits (nothing else is checked).
  aadhaarLength: "The Aadhaar number has 12 digits",
  samagra: "Samagra ID is 8 or 9 digits",
  apaar: "APAAR ID is 12 digits",
  pen: "PEN is 11 digits",
} as const;
