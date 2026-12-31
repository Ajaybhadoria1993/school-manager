import { cn } from "../../utils/helpers";
import type { ClassLeavePeriod } from "../../types";

/** The box of a period whose teacher is on leave that date. */
export const ON_LEAVE_BOX = "border-warning-line bg-warning-soft text-foreground";

/** What a period says while its teacher is on leave (2026-12-31, the owner): "Free period" until a teacher is put in for them, then the subject with that teacher. */
export function OnLeaveLesson({ leave, subject, className }: { leave: ClassLeavePeriod; subject: string; className?: string }) {
  return (
    <span className={cn("block w-full min-w-0 leading-tight", className)}>
      <span className="block break-words text-[13px] font-bold">
        {leave.substitute ? subject : "Free period"}
      </span>
      <span className="block break-words text-xs font-medium text-foreground-muted">
        {leave.substitute ?? `${subject} · ${leave.name}`}
      </span>
      <span className="block break-words text-[11px] font-bold text-warning">
        {leave.substitute ? `${leave.name} on leave` : "Teacher on leave"}
      </span>
    </span>
  );
}
