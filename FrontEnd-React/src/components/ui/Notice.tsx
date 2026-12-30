import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../utils/helpers";

const LOOKS = {
  warning: { box: "bg-warning-soft/60 text-foreground", icon: "text-warning" },
  success: { box: "bg-success-soft/60 text-foreground", icon: "text-success" },
  danger: { box: "border border-danger/30 bg-danger-soft text-danger", icon: "text-danger" },
} as const;

/** One thing a page has to say, with what can be done about it at its right. */
export function Notice({ tone = "warning", icon: Icon, role, action, children }: { tone?: keyof typeof LOOKS; icon: LucideIcon; role?: "alert" | "status"; action?: ReactNode; children: ReactNode }) {
  return (
    <div role={role} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-4 py-3 text-sm", LOOKS[tone].box)}>
      <Icon className={cn("size-4 shrink-0", LOOKS[tone].icon)} aria-hidden />
      <div className="min-w-0 flex-1 basis-52">{children}</div>
      {action}
    </div>
  );
}
