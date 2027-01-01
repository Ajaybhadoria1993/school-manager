import { clock12, weekdayDay } from '@/core/utils/dates';

/** The lines a paper was split into (Written / Oral / Rhymes), as one short text for a result row (2026-12-23). */
export interface ResultLine {
  name: string;
  max: number | null;
  marks: number | null;
  grade: string | null;
  /** Away for this line only; an older server leaves it out. */
  absent?: boolean;
}

/** An oral or a practical held on another day than its paper, or at its own time. An older server sends no time. */
export interface OtherDay {
  name: string;
  date: string;
  startTime?: string;
  endTime?: string;
}

/** "Oral: Wed, 20 Jan, 12:00 PM to 1:00 PM": one under the other; '' when there is none. */
export const otherDaysText = (days: readonly OtherDay[] | undefined): string =>
  (days ?? [])
    .map(d =>
      [
        `${d.name}: ${weekdayDay(d.date)}`,
        d.startTime && d.endTime
          ? `${clock12(d.startTime)} to ${clock12(d.endTime)}`
          : '',
      ]
        .filter(Boolean)
        .join(', '),
    )
    .join('\n');

/** "Written 26/30 · Oral 8/10 · Rhymes B1": a line with a grade shows the grade, a numbered line its marks out of its max, and a line the child was away for says Absent. */
export const linesText = (lines: readonly ResultLine[] | undefined): string =>
  (lines ?? [])
    .map(l =>
      l.absent
        ? `${l.name} Absent`
        : l.grade
        ? `${l.name} ${l.grade}`
        : l.max === null
        ? `${l.name} —`
        : `${l.name} ${l.marks ?? '—'}/${l.max}`,
    )
    .join(' · ');
