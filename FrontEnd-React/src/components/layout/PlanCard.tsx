import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router";
import { cn } from "../../utils/helpers";
import { PlanAvatar } from "./PlanAvatar";
import type { PlanLook } from "./planLook";

/** The head of the administrator's account menu: who, the school's plan, the day it lasts to, and the way to the Subscription page. */
export function PlanCard({ name, role, photo, look, onManage }: { name: string; role: string; photo?: string | null; look: PlanLook; onManage: () => void }) {
  return (
    <div role="group" aria-label="Your plan" data-plan={look.key} className={cn("rounded-xl border p-3", look.card)}>
      <div className="flex items-center gap-2.5">
        <PlanAvatar name={name} photo={photo} look={look} className="size-10 text-sm" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-sm font-bold leading-tight [overflow-wrap:anywhere] text-foreground">{name}</p>
          <p className="text-xs [overflow-wrap:anywhere] text-foreground-muted">{role}</p>
        </div>
        <span className={cn("shrink-0 rounded-full border bg-surface px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider", look.badge)}>{look.name}</span>
      </div>
      <div className="mt-3 flex items-center gap-2 rounded-lg bg-surface px-2.5 py-1.5 text-xs">
        <span className={cn("size-1.5 shrink-0 rounded-full", look.mark)} aria-hidden />
        <span className="min-w-0 flex-1 font-medium text-foreground-muted">{look.line}</span>
        <Link role="menuitem" to="/subscription" onClick={onManage} className="inline-flex shrink-0 items-center gap-0.5 font-bold text-foreground hover:underline">
          Manage
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
