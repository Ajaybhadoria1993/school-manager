/**
 * Times of day are kept as minutes after midnight (08:30 = 510): they add, compare and overlap without any date or time zone. The
 * API speaks "HH:MM" (24 hours), the way a bell schedule is written.
 */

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
