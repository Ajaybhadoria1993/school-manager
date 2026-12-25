/**
 * Times of day are kept as minutes after midnight (08:30 = 510): they add, compare and overlap without any date or time zone. The
 * API speaks "HH:MM" (24 hours) in its fields; every sentence written for a person (a refusal, a bell, a PDF) says AM / PM (`clock12`,
 * 2026-12-12, owner).
 */

import { DAY_NAMES } from "./constants";

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "08:30" -> 510; null for anything that is not a time of day. */
export function clockToMinutes(clock: string): number | null {
  const match = CLOCK.exec(clock);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 510 -> "08:30". */
export function minutesToClock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** 540 -> "9:00 AM", 750 -> "12:30 PM", 0 -> "12:00 AM": the way a school writes a time. */
export function clock12(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "13:00" of the API as a person reads it, "1:00 PM"; what is not a clock comes back as it is. */
export const clockWords = (clock: string): string => {
  const minutes = clockToMinutes(clock);
  return minutes === null ? clock : clock12(minutes);
};

/** "8:30 AM to 9:10 AM". */
export const spanWords = (span: { start: number; end: number }): string => `${clock12(span.start)} to ${clock12(span.end)}`;

export interface Span {
  start: number;
  end: number;
}

/** Two stretches of the day share some time (one ending as the other starts do not). */
export const overlaps = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;

/**
 * Which of the timetable's weeks a date is in (2026-12-06): a school week is Monday to Sunday and is numbered by the day of the month its
 * MONDAY falls on, so the whole week has one timetable. Monday the 1st to the 7th is Week 1, the 8th to the 14th Week 2, the 15th to the
 * 21st Week 3, the 22nd on Week 4 (a month with a fifth Monday has two Week 4s). `iso` is "YYYY-MM-DD".
 */
export function weekOfDate(iso: string): number {
  const date = new Date(`${iso}T00:00:00Z`);
  const sinceMonday = (date.getUTCDay() + 6) % 7;
  const monday = new Date(date.getTime() - sinceMonday * 86_400_000);
  return Math.min(4, Math.ceil(monday.getUTCDate() / 7));
}

/** Days in words, runs of three or more as a span: [1, 2, 3, 4, 5, 6] "Monday to Saturday"; [1, 3] "Monday and Wednesday"; [1, 2, 4] "Monday, Tuesday and Thursday". */
export function dayRange(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    if (j - i >= 2) parts.push(`${DAY_NAMES[sorted[i]]} to ${DAY_NAMES[sorted[j]]}`);
    else for (let k = i; k <= j; k += 1) parts.push(DAY_NAMES[sorted[k]]);
    i = j + 1;
  }
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
