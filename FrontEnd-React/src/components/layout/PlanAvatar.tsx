import { cn, initials } from "../../utils/helpers";
import type { PlanLook } from "./planLook";

/**
 * The account's picture (the photo, else the initials). For the administrator it wears the school's plan: a ring and a small mark in the
 * plan's colour. For everyone else it has the green dot.
 */
export function PlanAvatar({ name, photo, look, className }: { name: string; photo?: string | null; look: PlanLook | null; className?: string }) {
  const Mark = look?.icon;
  return (
    <span
      data-plan={look?.key}
      className={cn(
        "relative flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold",
        look ? cn("ring-2 ring-offset-1 ring-offset-surface", look.avatar) : "bg-primary text-white",
        className
      )}
    >
      {photo ? <img src={photo} alt="" className="size-full rounded-full object-cover" /> : initials(name)}
      {look && Mark ? (
        <span className={cn("absolute -bottom-1 -right-1 grid size-4 place-items-center rounded-full border-2 border-surface text-white", look.mark)} aria-hidden>
          <Mark className="size-2.5" />
        </span>
      ) : (
        <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-surface bg-success" aria-hidden />
      )}
    </span>
  );
}
