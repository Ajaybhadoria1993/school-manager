import { cn } from "../../../utils/helpers";

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** How complete a record is, as the ring of "Today's summary": the done part in colour, the percent in the middle. */
export function ProfileRing({ percent }: { percent: number }) {
  return (
    <div className="relative mx-auto my-3 size-32" role="img" aria-label={`Profile ${percent}% complete`}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="12" className="stroke-surface-muted" />
        {percent > 0 && (
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={`${(percent / 100) * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
            className={cn("transition-all duration-700", percent === 100 ? "stroke-success" : "stroke-primary")}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
        <span className="text-2xl font-bold tabular-nums text-foreground">{percent}%</span>
        <span className="text-xs font-semibold text-foreground-muted">complete</span>
      </div>
    </div>
  );
}
