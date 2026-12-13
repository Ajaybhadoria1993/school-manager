import { LucideIcon } from "lucide-react";
import { fullAmount } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { Card } from "./Card";

interface StatCardProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone?: "primary" | "success" | "warning" | "danger" | "info";
  hint?: string;
  /** Over the card's own (a tinted card, like the reference's green "Scheduled"). */
  className?: string;
}

const toneClasses = {
  primary: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
};

export function StatCard({ label, value, icon: Icon, tone = "primary", hint, className }: StatCardProps) {
  return (
    <Card className={cn("p-5", className)}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-body-label">{label}</p>
          <p className="mt-1.5 text-stat-value">{typeof value === "string" ? fullAmount(value) : value}</p>
          {hint && <p className="mt-1 text-caption-subtle">{hint}</p>}
        </div>
        <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", toneClasses[tone])}>
          <Icon className="size-5" />
        </div>
      </div>
    </Card>
  );
}
