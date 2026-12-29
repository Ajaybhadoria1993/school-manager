/** Words around a class's number that are not part of it. */
const CLASS_WORDS = new Set(["class", "std", "standard", "grade", "cls"]);
const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

/**
 * The number of a class from 1 to 12, read from the name the school gave it ("Class 5", "V", "5th", "XI Science", "Std 7 - A"), or
 * null: Nursery, LKG, UKG, KG 1, Play Group and anything else are not Class 1 to 12. The first word that is not "Class" / "Std"... is
 * the number; what follows (a section, a stream) does not matter. A previous school is needed for these classes, and only for them
 * (a child in the first years of school comes from home). The screens read a class's name the same way (`utils/classNumber.ts`).
 */
export function classNumber(name: string): number | null {
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w && !CLASS_WORDS.has(w));
  const first = words[0];
  if (!first) return null;
  const digits = /^(\d{1,2})(st|nd|rd|th)?$/.exec(first);
  const number = digits ? Number(digits[1]) : ROMAN[first];
  return number >= 1 && number <= 12 ? number : null;
}

/** What follows a class's number: "science" for "Class 11 Science". */
function afterNumber(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w && !CLASS_WORDS.has(w))
    .slice(1)
    .join(" ");
}

/**
 * The stream a class is taught in, as the school wrote it: "Science" for "Class 11 Science", "Arts & Humanities" for "XII - Arts &
 * Humanities". Only Class 11 and 12 have streams; null for any other class, and for Class 11 or 12 as a whole ("Class 11", "XII").
 * A single letter after the number is a section ("Class 11 A"), not a stream: a stream's name is at least two letters.
 */
export function streamOf(name: string): string | null {
  const number = classNumber(name);
  if (number !== 11 && number !== 12) return null;
  const words = name.trim().split(/\s+/);
  const at = words.findIndex((w) => !CLASS_WORDS.has(w.toLowerCase().replace(/[^a-z0-9]+/g, "")) && w.replace(/[^a-z0-9]+/gi, "") !== "");
  const rest = words
    .slice(at + 1)
    .join(" ")
    .replace(/^[\s\-–—:,./]+|[\s\-–—:,./]+$/g, "");
  return rest.length >= 2 ? rest : null;
}

/** Class 11 or 12 as a whole: a student must be put in one of its streams ("Class 11 Science"), never in this class. */
export function needsStream(name: string): boolean {
  const number = classNumber(name);
  return (number === 11 || number === 12) && streamOf(name) === null;
}

/** The years before Class 1, as schools name them. */
const BEFORE_CLASS_1 = /^(pre ?(nursery|primary|school|kg)|nursery|nur|[lu] ?k ?g|(jr |sr |junior |senior )?k ?g|kindergarten|play ?(group|school|way)?|prep|bal ?vatika|montessori|toddlers?)(?![a-z])/;
const isBeforeClass1 = (name: string) =>
  BEFORE_CLASS_1.test(
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
  );

/** Where the students of a class go when they pass. */
export interface ClassAbove<T> {
  /** The class suggested; undefined when the school has to choose it, or there is none. */
  next?: T;
  /** The classes to choose from: with `next`, it may be changed (another stream); without, one of them must be chosen. */
  choices: T[];
  /** Nothing above it: a student who passes leaves the school. */
  last: boolean;
  /** Class 11 or 12 above it has no streams yet, so nobody can be sent there. The class's name. */
  withoutStreams?: string;
}

/**
 * Where a student of `classes[at]` goes when they pass (`classes` is in teaching order; 2026-12-29, the owner: "number dekhkar chunna sahi h").
 *  - Class 1 to 12 go by their number: the next number, or, when the school does not have it but has a higher one (5, then 7), the school
 *    chooses. No higher number: the last class, whatever stands after it on the list ("Tuition Batch").
 *  - Class 11 and 12 as a whole are never an answer, only their streams. With one stream it is suggested, with several the school chooses.
 *    A student of a stream goes on in it, and may change to another; if the next year does not teach it, the school chooses.
 *  - Nursery, LKG, UKG go in the order of the list, the last of them to Class 1.
 *  - A class with a name of its own ("Tuition Batch") says nothing about what follows: the school chooses.
 */
export function classAbove<T extends { className: string }>(classes: readonly T[], at: number): ClassAbove<T> {
  const here = classes[at];
  if (!here) return { choices: [], last: false };
  const numberOf = (c: T) => classNumber(c.className);
  const open = classes.filter((c) => !needsStream(c.className));
  /** One of the classes that share the next number. */
  const oneOf = (upward: T[]): ClassAbove<T> => {
    const taught = upward.filter((c) => !needsStream(c.className));
    if (taught.length === 0) return { choices: [], last: false, withoutStreams: upward[0].className };
    const mine = afterNumber(here.className);
    const same = taught.find((c) => afterNumber(c.className) === mine);
    if (streamOf(here.className)) return { next: same, choices: same && taught.length === 1 ? [] : taught, last: false };
    if (taught.length === 1 || same) return { next: same ?? taught[0], choices: [], last: false };
    return { choices: taught, last: false };
  };

  const number = numberOf(here);
  if (number !== null) {
    const higher = classes.filter((c) => (numberOf(c) ?? 0) > number);
    if (higher.length === 0) return { choices: [], last: true };
    const upward = higher.filter((c) => numberOf(c) === number + 1);
    if (upward.length > 0) return oneOf(upward);
    const choices = higher.filter((c) => !needsStream(c.className));
    return choices.length > 0 ? { choices, last: false } : { choices, last: false, withoutStreams: higher[0].className };
  }

  const firstNumbered = classes.findIndex((c) => numberOf(c) !== null);
  const early = (c: T, i: number) => numberOf(c) === null && (isBeforeClass1(c.className) || i < firstNumbered);
  if (early(here, at)) {
    const next = classes.find((c, i) => i > at && early(c, i));
    if (next) return { next, choices: [], last: false };
    if (firstNumbered < 0) return { choices: [], last: true };
    const ones = classes.filter((c) => numberOf(c) === 1);
    if (ones.length > 0) return oneOf(ones);
    return { choices: open.filter((c) => numberOf(c) !== null), last: false };
  }
  const choices = open.filter((c) => c !== here);
  return { choices, last: choices.length === 0 };
}
