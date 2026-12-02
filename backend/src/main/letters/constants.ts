/**
 * Letters (2026-11-29, docs/letters.md): the joining letter of a teacher or a staff member who works at the school, and the experience letter of one
 * who has left. The school makes them from the wording it chose (Settings > Letter templates); two of each kind come ready.
 */

export const LETTER_KINDS = ["joining", "experience"] as const;
export type LetterKind = (typeof LETTER_KINDS)[number];
/** The letters in the number: JL/2026-2027/0001. */
export const LETTER_CODE: Record<LetterKind, string> = { joining: "JL", experience: "EL" };

export const MAX_LETTER_BODY = 5000;
export const MAX_POST = 80;
/** Salary, probation and timing: one line each, in the school's own words. */
export const MAX_LETTER_LINE = 80;
export const MAX_TEMPLATE_NAME = 60;
/** How many wordings of its own a school keeps for one kind. */
export const MAX_OWN_TEMPLATES = 10;

/**
 * The words in curly brackets a wording may use, by kind: the app fills them for the person. A line whose word has nothing to say (no salary was
 * written) is left out of the letter. The frontend fills them (utils/letters.ts); the server refuses a letter with one still in it.
 */
const BOTH = ["name", "post", "joining date", "employee code", "school name"] as const;
export const PLACEHOLDERS: Record<LetterKind, readonly string[]> = {
  joining: [...BOTH, "salary", "probation", "timing"],
  experience: [...BOTH, "last working day"],
};
export const PLACEHOLDER_PATTERN = /\{([^{}\n]*)\}/g;
/** The words in curly brackets of a text, once each. */
export const placeholdersIn = (text: string): string[] => [...new Set([...text.matchAll(PLACEHOLDER_PATTERN)].map((m) => m[1].trim().toLowerCase()))];

export interface ReadyTemplate {
  key: string;
  kind: LetterKind;
  name: string;
  body: string;
}

const lines = (...parts: string[]) => parts.join("\n");

/** The wordings every school starts with (the first of each kind is selected until the school chooses). */
export const READY_TEMPLATES: readonly ReadyTemplate[] = [
  {
    key: "joining-formal",
    kind: "joining",
    name: "Appointment letter",
    body: lines(
      "Dear {name},",
      "",
      "Subject: Appointment as {post}",
      "",
      "We are pleased to appoint you as {post} at {school name}. Your date of joining is {joining date}.",
      "",
      "Employee code: {employee code}",
      "Salary: {salary}",
      "Probation period: {probation}",
      "School timing: {timing}",
      "",
      "You are expected to follow the rules of the school and to carry out the duties given to you with care. Please bring your original certificates and an identity proof on your date of joining.",
      "",
      "Kindly sign a copy of this letter as your acceptance.",
      "",
      "We welcome you and wish you every success."
    ),
  },
  {
    key: "joining-short",
    kind: "joining",
    name: "Joining letter (short)",
    body: lines(
      "Dear {name},",
      "",
      "We are happy to tell you that you have been selected to join {school name} as {post} from {joining date}.",
      "",
      "Salary: {salary}",
      "Probation period: {probation}",
      "School timing: {timing}",
      "",
      "We look forward to working with you."
    ),
  },
  {
    key: "experience-formal",
    kind: "experience",
    name: "Experience certificate",
    body: lines(
      "To whom it may concern,",
      "",
      "This is to certify that {name} worked at {school name} as {post} from {joining date} to {last working day}.",
      "",
      "Employee code: {employee code}",
      "",
      "During this period their work and conduct were found to be satisfactory. They were sincere and carried out their duties with responsibility.",
      "",
      "We wish {name} every success in the future."
    ),
  },
  {
    key: "experience-short",
    kind: "experience",
    name: "Experience letter (short)",
    body: lines("To whom it may concern,", "", "{name} served {school name} as {post} from {joining date} to {last working day}.", "", "We thank {name} for their service and wish them all the best."),
  },
];
