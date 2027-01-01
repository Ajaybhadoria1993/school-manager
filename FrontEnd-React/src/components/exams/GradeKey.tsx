import type { MarksSheet } from "../../types";

/** Which grade is for how many per cent, above the boxes where grades are given (2027-01-01, the owner: "kitne se kitne number par kaunsa grade"). */
export function GradeKey({ scale }: { scale: MarksSheet["scale"] }) {
  if (!scale?.length) return null;
  return (
    <ul aria-label="Grades" className="flex flex-wrap gap-2">
      {scale.map((g) => (
        <li key={g.name} className="inline-flex items-center gap-1.5 rounded-lg bg-primary-soft/60 px-2.5 py-1 text-xs">
          <span className="font-bold text-primary-deep">{g.name}</span>
          <span className="text-foreground-muted">{`${g.from}–${g.to}%`}</span>
        </li>
      ))}
    </ul>
  );
}
