import { Link } from "react-router";
import type { ReactNode } from "react";
import { Check, X } from "lucide-react";
import type { Trend } from "../../../utils/dashboardOffice";
import { fullAmount } from "../../../utils/fees";
import { cn } from "../../../utils/helpers";

/**
 * One figure of the top row, in the look of Infinity Medisetu's stat card (2026-11-10): a tinted icon, what it counts, the number, and under it
 * how it went against the days before (an arrow and a percent, then "vs yesterday"). A card with a `hint` says that instead (a count of
 * people has no change). A `href` makes the whole card a link; the card is its own group, named by what it counts.
 */
export function MetricCard({
  icon,
  label,
  value,
  trend,
  versus,
  hint,
  href,
  iconClass,
  className,
  pill,
}: {
  icon: ReactNode;
  label: string;
  /** What is counted; null while it is not known (a dash is shown, never a 0). */
  value: string | null;
  trend?: Trend | null;
  /** "vs yesterday", "vs 1 yesterday": said after the change. */
  versus?: string;
  hint?: string;
  href?: string | null;
  /** The colours of the icon's box. */
  iconClass: string;
  className?: string;
  /** A tinted card with a pill at its right ("In Balance"): the figure that sums the others up. */
  pill?: { text: string; good: boolean };
}) {
  const body = (
    <div role="group" aria-label={label} className="flex min-w-0 flex-1 flex-col items-start gap-2 @[190px]:flex-row @[190px]:gap-3">
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", iconClass)} aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <span className="block text-body-label">{label}</span>
        <span className={cn("mt-0.5 block whitespace-nowrap text-stat-value", pill && (pill.good ? "text-success!" : "text-danger!"))}>{value === null ? "–" : fullAmount(value)}</span>
        {hint ? (
          <span className="mt-0.5 block truncate text-caption-subtle">{hint}</span>
        ) : trend ? (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1 text-caption-subtle">
            <span className={cn("font-semibold", trend.tone === "good" ? "text-success" : trend.tone === "bad" ? "text-danger" : "text-foreground-muted")}>{trend.text}</span>
            {versus && <span>{versus}</span>}
          </span>
        ) : pill ? null : (
          <span className="mt-0.5 hidden h-4 sm:block" aria-hidden />
        )}
      </div>
      {pill && (
        <span className={cn("flex shrink-0 items-center gap-1.5 self-center rounded-full bg-surface px-3 py-1.5 text-xs font-bold", pill.good ? "text-success" : "text-danger")}>
          {pill.good ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
          {pill.text}
        </span>
      )}
    </div>
  );
  const frame = cn("@container flex min-w-0 rounded-2xl border border-border bg-surface p-3.5 shadow-card", pill && (pill.good ? "bg-success-soft!" : "bg-danger-soft!"), className);
  return href ? (
    <Link to={href} className={cn(frame, "transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20")}>
      {body}
    </Link>
  ) : (
    <div className={frame}>{body}</div>
  );
}
