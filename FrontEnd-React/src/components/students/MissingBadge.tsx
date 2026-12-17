import { CircleAlert } from "lucide-react";

/**
 * "3 to fill in" beside a student who has details still missing (a bulk upload never stops for them: the student's page lists them).
 * Nothing is drawn for a complete student.
 */
export function MissingBadge({ count }: { count?: number }) {
  if (!count) return null;
  return (
    <span
      title="Details still to be filled in: open the student"
      className="inline-flex items-center gap-1 rounded-md bg-warning-soft px-1.5 py-0.5 text-[11px] font-bold text-warning ring-1 ring-inset ring-warning-line"
    >
      <CircleAlert className="size-3 shrink-0" aria-hidden />
      {count} to fill in
    </span>
  );
}
