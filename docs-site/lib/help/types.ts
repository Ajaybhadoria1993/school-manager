// The help centre's content (/help). Each article is a list of steps. help-tools/capture.mjs replays the steps in the real app,
// with a made-up demo school, and takes the pictures: a step that names something the app no longer shows makes the run fail.

/** What a step points at, by what is written on it (or, rarely, by a CSS rule). */
export type Target = {
  text?: string;
  label?: string;
  css?: string;
  /** The words only have to start with `text` / `label`. */
  starts?: boolean;
  nth?: number;
  within?: string;
};

export type Step = {
  title: string;
  /** Simple English: what to do, and what happens. */
  text: string;
  /** Highlighted in the picture. Left out: the plain screen. */
  target?: Target;
  /** What the capture does after taking the picture. Left out: nothing. */
  do?: "click" | "type" | "pick";
  /** The words to type, or the choice to pick. */
  value?: string;
  /** For a pick: the choice only has to start with `value`. */
  starts?: boolean;
  /** Open this page before the step. */
  go?: string;
  /** Words that must be on the screen at this step (checks a result). */
  expect?: string;
};

export type Who = "admin" | "teacher" | "reception" | "accountant" | "none";

export type Article = {
  slug: string;
  category: CategoryId;
  title: string;
  summary: string;
  /** Who can do this, as written on the page. */
  who: string;
  /** Other words people may search with (English or Hinglish). */
  words: string;
  /** Who the capture signs in as, and the first page. */
  as: Who;
  start: string;
  steps: Step[];
  /** What happens after the last step. */
  after?: string;
  tips?: string[];
  faqs?: { q: string; a: string }[];
};

export type CategoryId = "start" | "setup" | "people" | "students" | "attendance" | "academics" | "fees" | "transport" | "office";
