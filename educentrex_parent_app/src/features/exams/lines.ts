/** The lines a paper was split into (Written / Oral / Rhymes), as one short text for a result row (2026-12-23). */
export interface ResultLine {
  name: string;
  max: number | null;
  marks: number | null;
  grade: string | null;
}

/** "Written 26/30 · Oral 8/10 · Rhymes B1": a line with a grade shows the grade, a numbered line its marks out of its max. */
export const linesText = (lines: readonly ResultLine[] | undefined): string =>
  (lines ?? [])
    .map(l =>
      l.grade
        ? `${l.name} ${l.grade}`
        : l.max === null
        ? `${l.name} —`
        : `${l.name} ${l.marks ?? '—'}/${l.max}`,
    )
    .join(' · ');
