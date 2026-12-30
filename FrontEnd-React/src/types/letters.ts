/** Joining and experience letters of teachers and staff (docs/letters.md). */
import type { SchoolHeader } from "./documents";

export type LetterKind = "joining" | "experience";
export type LetterPersonType = "teacher" | "staff";

/** A letter as a list names it. */
export interface LetterRef {
  id: string;
  number: string;
  issuedOn: string;
}

/** A teacher or a staff member on the Letters page, with the letters they have. A staff member who also teaches is listed once, as staff. */
export interface LetterPerson {
  key: string;
  type: LetterPersonType;
  id: string;
  /** Their teacher record: a teacher's own, or that of a staff member who teaches. */
  teacherId: string | null;
  name: string;
  post: string;
  employeeCode: string | null;
  joiningDate: string | null;
  working: boolean;
  alsoTeaches: boolean;
  hasLogin: boolean;
  /** Left here but still works on these boards / branches: no experience letter until they leave them too. */
  worksIn: string[];
  joining: LetterRef | null;
  experience: LetterRef | null;
}

/** The template a new letter starts from. */
export interface LetterWording {
  key: string;
  name: string;
  body: string;
}

export interface LettersOverview {
  schoolName: string;
  people: LetterPerson[];
  templates: Record<LetterKind, LetterWording>;
}

export interface LetterFacts {
  post: string;
  employeeCode: string | null;
  joiningDate: string;
  lastDay: string | null;
  salary: string | null;
  probation: string | null;
  timing: string | null;
}

/** One letter, with what its page prints around it. */
export interface Letter extends LetterRef {
  kind: LetterKind;
  body: string;
  facts: LetterFacts;
  person: { type: LetterPersonType; id: string; name: string };
  status: "valid" | "cancelled";
  cancelReason: string | null;
  cancelledBy: string | null;
  issuedBy: string;
  school: SchoolHeader;
  principalName: string | null;
}

/** A line of "My letters". */
export interface MyLetter extends LetterRef {
  kind: LetterKind;
}

export interface NewLetter {
  kind: LetterKind;
  post: string;
  joiningDate: string;
  lastDay?: string;
  salary?: string;
  probation?: string;
  timing?: string;
  body: string;
}

export interface LetterTemplate {
  key: string;
  kind: LetterKind;
  name: string;
  body: string;
  /** One of those every school starts with. */
  ready: boolean;
  /** A ready one the school rewrote. */
  changed: boolean;
  /** The one the Letters page uses. */
  selected: boolean;
}

export interface LetterTemplates {
  templates: LetterTemplate[];
  /** The words in curly brackets each kind may use. */
  placeholders: Record<LetterKind, string[]>;
}
