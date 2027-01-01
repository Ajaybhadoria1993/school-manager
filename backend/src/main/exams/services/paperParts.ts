import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { minutesToClock } from "../../timetable/time";
import type { MarkLine } from "./marksLines";

/** One line of a paper (2026-12-23): "Written" out of 80, or "Rhymes" with a grade only (`max` null). */
export interface PaperPart {
  name: string;
  max: number | null;
  /** The day it is held on, when that is not the paper's own. */
  date?: Date | null;
  /** Its own time, when that is not the paper's: both or neither. */
  start?: number | null;
  duration?: number | null;
}
type Hours = { date: Date; start: number; duration: number; parts?: readonly PaperPart[] | null };

const day = (d: Date) => d.toISOString().slice(0, 10);

/** The lines held on another day than the paper (an oral, a practical), with their days. */
export const datedParts = (paper: { date: Date; parts?: readonly PaperPart[] | null }): { name: string; date: string }[] =>
  (paper.parts ?? []).flatMap((p) => (p.date && day(p.date) !== day(paper.date) ? [{ name: p.name, date: day(p.date) }] : []));

/** The lines held apart from the paper, on another day or at a time of their own, with when; one with no time of its own takes the paper's hours. */
export const sittingsOf = (paper: Hours): { name: string; date: string; start: number; duration: number }[] =>
  (paper.parts ?? []).flatMap((p) => {
    const date = day(p.date ?? paper.date);
    const own = p.start != null && p.duration != null;
    return own || date !== day(paper.date) ? [{ name: p.name, date, start: own ? p.start! : paper.start, duration: own ? p.duration! : paper.duration }] : [];
  });

/** The same as the API says it: "Oral", "2027-01-14", "12:00" to "13:00". */
export interface OtherDayDto {
  name: string;
  date: string;
  startTime: string;
  endTime: string;
}
export const otherDaysOf = (paper: Hours): { otherDays?: OtherDayDto[] } => {
  const found = sittingsOf(paper);
  return found.length > 0 ? { otherDays: found.map((s) => ({ name: s.name, date: s.date, startTime: minutesToClock(s.start), endTime: minutesToClock(s.start + s.duration) })) } : {};
};

/** The day of each line, by its name as it is compared; a line with none of its own is held with the paper. */
export const partDays = (paper: { date: Date; parts?: readonly PaperPart[] | null }): Map<string, string> => new Map((paper.parts ?? []).map((p) => [nameKeyOf(p.name), day(p.date ?? paper.date)]));

/** The first and the last day something of the paper is held. */
export function spanOf(paper: { date: Date; parts?: readonly PaperPart[] | null }): { first: string; last: string } {
  const days = (paper.parts ?? []).length >= 2 ? [...partDays(paper).values()].sort() : [day(paper.date)];
  return { first: days[0], last: days[days.length - 1] };
}

/** The same days and times of their own for the same lines. */
export const sameDaysOf = (a: { date: Date; parts?: readonly PaperPart[] | null }, b: { date: Date; parts?: readonly PaperPart[] | null }): boolean => {
  const own = (x: typeof a) => JSON.stringify([datedParts(x), (x.parts ?? []).map((p) => [p.start ?? null, p.duration ?? null])]);
  return own(a) === own(b);
};

/** What a paper is out of when it has lines: what they add up to; null when every line takes a grade only (nothing to add up). */
export const totalOfParts = (parts: readonly PaperPart[]): number | null => {
  const numbers = parts.filter((p): p is { name: string; max: number } => p.max !== null);
  return numbers.length === 0 ? null : numbers.reduce((total, p) => total + p.max, 0);
};

/** The lines marks are entered on for a paper: its own lines (two or more), else none: the paper is one box. */
export const linesOfPaper = (paper: { parts?: readonly PaperPart[] | null }): MarkLine[] => {
  const parts = paper.parts ?? [];
  return parts.length >= 2 ? parts.map((p) => ({ name: p.name, max: p.max ?? null })) : [];
};

/** The same lines, as the paper keeps them: same names, same order, same marks. */
export const samePartsOf = (a: readonly PaperPart[] | null | undefined, b: readonly PaperPart[] | null | undefined): boolean => {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((p, i) => nameKeyOf(p.name) === nameKeyOf(y[i].name) && (p.max ?? null) === (y[i].max ?? null));
};
