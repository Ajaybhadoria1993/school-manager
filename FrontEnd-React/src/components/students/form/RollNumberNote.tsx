import { skipToken } from "@reduxjs/toolkit/query";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";
import { useGetRollCheckQuery } from "../../../redux/api/studentsApi";
import type { RollCheckQuery } from "../../../types";

/** "Class 5 B", "Class 1": the place of a student with the same roll number. */
const placeOf = (o: { className: string; sectionName: string | null }) => (o.sectionName ? `${o.className} ${o.sectionName}` : o.className);

/**
 * Under the roll number box: who already has the number typed (the same section, which the server refuses), and who has the same
 * number in another class or section (allowed, but the school should know). Asked once the number has stopped changing, and only for
 * a whole number in range with its class (and section) picked: one small read, nothing while the box is empty.
 */
export function RollNumberNote({ query }: { query: RollCheckQuery | null }) {
  const key = query ? JSON.stringify(query) : "";
  const settled = useDebouncedValue(key, 400);
  // Nothing is shown (or asked) while the number is still being typed: only for what has stopped changing.
  const res = useGetRollCheckQuery(settled && settled === key ? (JSON.parse(settled) as RollCheckQuery) : skipToken);
  const found = settled === key ? res.data?.data : undefined;
  if (!query || !found || (!found.sameSection && found.others.length === 0)) return null;
  return (
    <div className="space-y-1 text-xs" aria-live="polite">
      {found.sameSection && (
        <p className="font-medium text-danger">
          Roll number {query.rollNumber} is already {found.sameSection.name}&apos;s in this class. Choose another one.
        </p>
      )}
      {found.others.length > 0 && (
        <p className="text-foreground-muted">Same roll number in other classes: {found.others.map((o) => `${o.name} (${placeOf(o)})`).join(", ")}.</p>
      )}
    </div>
  );
}
