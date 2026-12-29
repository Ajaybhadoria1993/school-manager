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

/** The usual classes before Class 1, by name, lowest first. The rest (Prep, Montessori) have no fixed place: the school's list says. */
const EARLY_LEVELS: RegExp[] = [
  /^(play ?(group|school|way)|toddlers?)\b/,
  /^pre ?nursery\b/,
  /^(nursery|nur)\b/,
  /^(l ?k ?g|(jr|junior) k ?g|k ?g ?(1|i))\b/,
  /^(k ?g|kindergarten)$/,
  /^(u ?k ?g|(sr|senior) k ?g|k ?g ?(2|ii))\b/,
];
function earlyLevel(name: string): number | null {
  const plain = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/^class /, "");
  const at = EARLY_LEVELS.findIndex((level) => level.test(plain));
  return at < 0 ? null : at;
}

/**
 * The classes before Class 1 in the order they are studied in: the list's, except that Nursery, LKG and UKG stand in their own order even
 * when the list has them mixed up (LKG above Nursery), so that nobody is sent down.
 */
function earlyClasses<T extends { className: string }>(classes: readonly T[]): T[] {
  const firstNumbered = classes.findIndex((c) => classNumber(c.className) !== null);
  const early = classes.filter((c, i) => classNumber(c.className) === null && (isBeforeClass1(c.className) || i < firstNumbered));
  const levelOf = (c: T) => earlyLevel(c.className);
  // The usual ones share out the places they hold on the list by their level; one with a name of its own keeps its place.
  const usual = early.filter((c) => levelOf(c) !== null).sort((a, b) => levelOf(a)! - levelOf(b)!);
  return early.map((c) => (levelOf(c) === null ? c : usual.shift()!));
}

/**
 * How high each class stands, to tell a class below or a class left out: 1 to 12 by its number, the ones before Class 1 below that, in
 * order; null for a class with a name of its own ("Tuition Batch"), which is neither above nor below. The streams of a class stand equal.
 */
export function classRanks<T extends { className: string }>(classes: readonly T[]): (number | null)[] {
  const early = earlyClasses(classes);
  return classes.map((c) => {
    const number = classNumber(c.className);
    if (number !== null) return number;
    const at = early.indexOf(c);
    if (at < 0) return null;
    // Two classes of one level (Nursery A, Nursery B) stand equal.
    const level = earlyLevel(c.className);
    return (level === null ? at : early.findIndex((x) => earlyLevel(x.className) === level)) - early.length;
  });
}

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
 *  - Nursery, LKG, UKG go in their order (`earlyClasses`), the last of them to Class 1.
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

  const early = earlyClasses(classes);
  if (early.includes(here)) {
    const next = early[early.indexOf(here) + 1];
    if (next) return { next, choices: [], last: false };
    if (!classes.some((c) => numberOf(c) !== null)) return { choices: [], last: true };
    const ones = classes.filter((c) => numberOf(c) === 1);
    if (ones.length > 0) return oneOf(ones);
    return { choices: open.filter((c) => numberOf(c) !== null), last: false };
  }
  const choices = open.filter((c) => c !== here);
  return { choices, last: choices.length === 0 };
}
