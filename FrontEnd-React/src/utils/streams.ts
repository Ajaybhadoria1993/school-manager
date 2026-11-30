import { MAX_STREAM_NAME } from "../constants/schoolOptions";
import type { AcademicStructure, ClassItem } from "../types";
import { classNumber, streamOf } from "./classNumber";

/**
 * A new stream of Class 11 or 12 added while students are admitted (Add student, bulk upload). A stream is a class of its own
 * ("Class 11 Biology"), so adding one adds a class.
 */

/** The seats a new stream starts with when the school has no stream class to go by. */
const USUAL_SEATS = 40;

const keyOf = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const isSenior = (c: ClassItem) => [11, 12].includes(classNumber(c.name) ?? 0);

/** The class a stream makes: "Class 11 Biology". */
export const streamClassName = (number: 11 | 12, stream: string) => `Class ${number} ${stream.trim().replace(/\s+/g, " ")}`;

/** The streams the school has for Class 11 or 12, as written. */
export const streamsOf = (classes: readonly ClassItem[], number: 11 | 12): string[] =>
  classes.filter((c) => classNumber(c.name) === number).flatMap((c) => streamOf(c.name) ?? []);

/** "computer science" -> "Computer Science"; capitals the school wrote stay ("PCM"). */
export const streamTitle = (typed: string) => typed.trim().replace(/\s+/g, " ").replace(/(^|[\s+&/(-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());

/** How many letters have to change to turn one word into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

/** The school's stream a mistyped one most likely means ("Scince" -> "Science"): one letter off a short word, two off a long one. */
export function closestStream(typed: string, streams: readonly string[]): string | undefined {
  const word = keyOf(typed);
  const allowed = word.length >= 7 ? 2 : word.length >= 4 ? 1 : 0;
  const near = streams.map((name) => ({ name, off: distance(word, keyOf(name)) })).filter((s) => s.off <= allowed);
  return near.sort((a, b) => a.off - b.off)[0]?.name;
}

/** What is wrong with the name of a new stream of Class 11 or 12, or null. */
export function newStreamProblem(name: string, number: 11 | 12, classes: readonly ClassItem[]): string | null {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) return "Enter the stream";
  // One letter after the number is a section, not a stream.
  if (clean.length < 2 || streamOf(streamClassName(number, clean)) === null) return "A stream's name has at least 2 letters";
  if (clean.length > MAX_STREAM_NAME) return `Keep the stream under ${MAX_STREAM_NAME} characters`;
  if (/[<>]/.test(clean)) return "The stream cannot contain < or >";
  const have = streamsOf(classes, number).find((s) => keyOf(s) === keyOf(clean));
  return have ? `${streamClassName(number, have)} is already there` : null;
}

/** The department a new stream's class goes into: the one its sister streams are in, else the senior one, else none. */
export function streamDepartment(number: 11 | 12, structure: AcademicStructure): string | null {
  const placed = structure.classes.filter((c) => c.departmentId && isSenior(c));
  const sister = placed.find((c) => classNumber(c.name) === number) ?? placed[0];
  return sister?.departmentId ?? structure.departments.find((d) => /senior|higher/i.test(d.name))?.id ?? null;
}

/** The seats a new stream starts with: what most of the school's stream classes have, or at least the students waiting for it. */
export function streamSeats(classes: readonly ClassItem[], students = 0): number {
  const counts = new Map<number, number>();
  for (const c of classes) if (isSenior(c) && c.capacity) counts.set(c.capacity, (counts.get(c.capacity) ?? 0) + 1);
  const usual = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? USUAL_SEATS;
  return Math.max(usual, students);
}
