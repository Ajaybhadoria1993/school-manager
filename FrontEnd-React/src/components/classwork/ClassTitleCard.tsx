import { School } from "lucide-react";
import { cn, initials } from "../../utils/helpers";
import { Card } from "../ui/Card";

/** A teacher of the class with their initials, in a tinted pill. */
function Post({ words, name, tone, badge }: { words: string; name: string; tone: string; badge: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-sm font-bold", tone)}>
      <span aria-hidden className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] text-primary-foreground", badge)}>
        {initials(name)}
      </span>
      <span>{`${words}: ${name}`}</span>
    </span>
  );
}

/**
 * A class of the teacher's and who teaches it, on top of their class pages (My class, Time table); with what they teach there. `rich`
 * (My class, 2026-12-05): the class with its icon, the teachers with their initials, and under a line the subjects as chips.
 */
export function ClassTitleCard({ label, classTeacher, helper, motherWay, subjects = [], rich = false }: { label: string; classTeacher: { name: string } | null; helper: { name: string } | null; motherWay: boolean; subjects?: string[]; rich?: boolean }) {
  const post = motherWay ? "Mother teacher" : "Class teacher";
  if (rich) {
    return (
      <Card className="px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <span className="flex items-center gap-3">
            <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-deep">
              <School className="size-5" />
            </span>
            <h2 className="text-xl font-bold text-foreground">{label}</h2>
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {classTeacher && <Post words={post} name={classTeacher.name} tone="bg-primary-soft text-primary-deep" badge="bg-primary-deep" />}
            {helper && <Post words="Helper teacher" name={helper.name} tone="bg-info-soft text-info" badge="bg-info" />}
          </span>
        </div>
        {subjects.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <span className="text-sm font-semibold text-foreground-muted">You teach:</span>
            <ul aria-label="You teach" className="flex flex-wrap gap-2">
              {subjects.map((s) => (
                <li key={s} className="rounded-full border border-border bg-surface-muted/60 px-3 py-1 text-xs font-semibold text-foreground">
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    );
  }
  return (
    <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
      <h2 className="text-section-heading">{label}</h2>
      <span className="flex flex-wrap items-center gap-2">
        {classTeacher && <span className="rounded-full bg-primary-soft px-3 py-1 text-sm font-bold text-primary-deep">{`${post}: ${classTeacher.name}`}</span>}
        {helper && <span className="rounded-full bg-info-soft px-3 py-1 text-sm font-bold text-info">{`Helper teacher: ${helper.name}`}</span>}
      </span>
      {subjects.length > 0 && <span className="text-sm text-foreground-muted">{`You teach: ${subjects.join(", ")}`}</span>}
    </Card>
  );
}
