import { CircleAlert } from "lucide-react";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";

/**
 * What the student still lacks, with a way to fill it in: shown on the student's page only when something is missing (a student that a
 * bulk upload brought with a name and a class has most of this list). Nothing is drawn for a complete student. Fill in opens the edit
 * page, which has a place for every one of them, a missing parent included (the father's or the mother's boxes, like the admission form).
 * `parents` are the relations of the parents the student has: a school that needs both a father and a mother is told which one is
 * lacking ("Mother's details").
 */
export function MissingDetailsCard({ missing, parents = [], onFill }: { missing: string[]; parents?: string[]; onFill?: () => void }) {
  if (missing.length === 0) return null;
  const lacking = parents.length === 0 ? null : !parents.includes("Father") ? "Father" : !parents.includes("Mother") ? "Mother" : null;
  const label = (m: string) => (m === "Father and mother" && lacking ? `${lacking}'s details` : m);
  return (
    <Card aria-label="Details to fill in" className="flex flex-wrap items-center gap-3 border-warning-line bg-warning-soft/60 px-5 py-4">
      <CircleAlert className="size-5 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-foreground">
          {missing.length} detail{missing.length === 1 ? "" : "s"} to fill in
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {missing.map((m) => (
            <li key={m} className="rounded-md bg-surface px-2 py-0.5 text-xs font-semibold text-foreground ring-1 ring-inset ring-warning-line">
              {label(m)}
            </li>
          ))}
        </ul>
      </div>
      {onFill && (
        <Button size="sm" onClick={onFill}>
          Fill in
        </Button>
      )}
    </Card>
  );
}
