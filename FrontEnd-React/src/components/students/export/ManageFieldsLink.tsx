import { Link } from "react-router";
import { ListChecks } from "lucide-react";
import type { FieldsFrom } from "../../../pages/school/ManageFields";
import type { TeacherFieldsFrom } from "../../../pages/school/TeacherFields";
import { cn } from "../../../utils/helpers";
import { WithTip } from "../../ui/Hint";

/** The look of the page's outline buttons, as a link (the same as `Button variant="outline"`). */
const OUTLINE =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-[#cbd5e1] hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

/**
 * "Manage fields": the way to the school's fields (`/school/students/fields`, a page of its own) from the screens where a school needs
 * them before it has students to export (Add student, Bulk upload, the empty Students page). `from` tells that page where Back goes. `guard` can
 * hold the click back (it returns false after asking something, such as Add student's "what you typed is cleared"). The teachers' pages
 * use it too, with their own page (`to`) and words (`tip`).
 */
export function ManageFieldsLink({
  from,
  guard,
  className,
  to = "/school/students/fields",
  tip = "Choose what Add student asks, step by step, and the columns of the Excel. A mandatory detail is in both.",
}: {
  from?: FieldsFrom | TeacherFieldsFrom;
  guard?: () => boolean;
  className?: string;
  to?: string;
  tip?: string;
}) {
  return (
    <WithTip tip={tip}>
      <Link
        to={to}
        state={{ from }}
        onClick={(e) => {
          if (guard && !guard()) e.preventDefault();
        }}
        className={cn(OUTLINE, className)}
      >
        <ListChecks className="size-4" aria-hidden />
        Manage fields
      </Link>
    </WithTip>
  );
}
