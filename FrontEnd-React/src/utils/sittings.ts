/**
 * When a class sits for what (2027-01-01, the owner: "14 ko 12 se 1 oral rakha to 9 se 12 exam ho sakta hai; oral 9 se 12 ke beech hai to us din exam nahi hoga"): every paper, and each
 * oral or practical held on another day or at a time of its own. Two of them never meet.
 */
import type { ExamTimes, PaperPart } from "../types";
import { shortDay } from "./calendar";
import { clock12 } from "./clock";

/** A part of a paper held apart from it: on another day, or at its own time. */
export interface PartSitting extends ExamTimes {
  name: string;
  max: number | null;
  date: string;
}

type Timed = ExamTimes & { date: string };

/** The parts of a paper held apart from it. One with no time of its own takes the paper's hours on its day. */
export const sittingsOf = (p: Timed & { parts?: readonly PaperPart[] }): PartSitting[] =>
  (p.parts ?? []).flatMap((x) => (x.date || x.startTime ? [{ name: x.name, max: x.max, date: x.date || p.date, startTime: x.startTime || p.startTime, endTime: x.endTime || p.endTime }] : []));

/** One thing on a class's days: a paper (`part` -1) or a part of it, of the row or the paper `owner`. */
export interface Sitting extends Timed {
  owner: string;
  part: number;
  /** "Dance", "English (Oral)". */
  label: string;
}

const meet = (a: Timed, b: Timed) => a.date === b.date && a.startTime < b.endTime && b.startTime < a.endTime;
const isSame = (a: Sitting, b: Sitting) => a.owner === b.owner && a.part === b.part;

export const timeRange = (t: ExamTimes) => `${clock12(t.startTime)} to ${clock12(t.endTime)}`;

/** What a sitting meets, or undefined. Two papers on one day are refused as such, so a paper is only held against the parts of the others. */
export const metBy = (one: Sitting, all: readonly Sitting[]): Sitting | undefined => all.find((o) => !isSame(o, one) && (one.part >= 0 || (o.part >= 0 && o.owner !== one.owner)) && meet(one, o));

/** "Dance is on 14 Jan, 9:00 AM to 12:00 PM." */
export const whenText = (s: Sitting) => `${s.label} is on ${shortDay(s.date)}, ${timeRange(s)}.`;
