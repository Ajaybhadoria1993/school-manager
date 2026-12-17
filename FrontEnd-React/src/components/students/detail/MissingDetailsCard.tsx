import { CircleAlert } from "lucide-react";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";

/**
 * What the student still lacks, with a way to fill it in: shown on the student's page only when something is missing (a student that a
 * bulk upload brought with a name and a class has most of this list). Nothing is drawn for a complete student.
 */
export function MissingDetailsCard({ missing, onFill, onAddParent }: { missing: string[]; onFill?: () => void; onAddParent?: () => void }) {
  if (missing.length === 0) return null;
  return (
    <Card aria-label="Details to fill in" className="flex flex-wrap items-center gap-3 border-warning-line bg-warning-soft/60 px-5 py-4">
      <CircleAlert className="size-5 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-foreground">
          {missing.length} detail{missing.length === 1 ? "" : "s"} to fill in
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {missing.map((label) => (
            <li key={label} className="rounded-md bg-surface px-2 py-0.5 text-xs font-semibold text-foreground ring-1 ring-inset ring-warning-line">
              {label}
            </li>
          ))}
        </ul>
      </div>
      {onAddParent && missing.includes("Parent's name") && (
        <Button size="sm" variant="outline" onClick={onAddParent}>
          Add parent
        </Button>
      )}
      {onFill && (
        <Button size="sm" onClick={onFill}>
          Fill in
        </Button>
      )}
    </Card>
  );
}
