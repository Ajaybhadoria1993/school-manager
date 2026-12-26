/** Arithmetic on calendar days written "2027-03-04". */
const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
const toDay = (date: Date) => date.toISOString().slice(0, 10);
const DAY_MS = 24 * 60 * 60 * 1000;

export const addDays = (day: string, count: number): string => toDay(new Date(toDate(day).getTime() + count * DAY_MS));

/** The same date some months on; the 31st of a shorter month is its last day. */
export function addMonths(day: string, count: number): string {
  const from = toDate(day);
  const last = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + count + 1, 0)).getUTCDate();
  return toDay(new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + count, Math.min(from.getUTCDate(), last))));
}

/** Months left from `from` to `to`, a part of a month counted as a whole one (so a plan with 40 days left has 2 months). At least 1, at most 12. */
export function monthsLeft(from: string, to: string): number {
  let months = 1;
  while (addDays(addMonths(from, months), -1) < to && months < 12) months += 1;
  return months;
}

export const daysBetween = (from: string, to: string): number => Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY_MS);
