import type { LetterKind } from "../types";

/** What each kind of letter is called. */
export const LETTER_NAMES: Record<LetterKind, string> = { joining: "Joining letter", experience: "Experience letter" };

/** The longest a letter and a template's name may be (the server's rules). */
export const MAX_LETTER_BODY = 5000;
export const MAX_TEMPLATE_NAME = 60;
export const MAX_POST = 80;
export const MAX_LETTER_LINE = 80;
