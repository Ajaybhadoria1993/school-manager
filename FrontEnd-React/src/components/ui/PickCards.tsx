import { Fragment, useId } from "react";
import { cn } from "../../utils/helpers";

export interface PickCard {
  /** "" = the first card, which takes the choice away ("All classes"). */
  value: string;
  label: string;
  /** A small line under the name (how many work in a department). */
  hint?: string;
  /**
   * The tag of the card (2026-12-26, the owner): `done` "Taken" (the class took the day's attendance), `due` "Not taken".
   * `status` is the same said in words, for a screen reader and the hover.
   */
  tone?: "done" | "due";
  status?: string;
  /**
   * How many of the people of the card have a mark (Teacher attendance, 2026-12-26, the owner: "jitna attendance h utna green rhe baaki red"):
   * its tag says Taken (all), Not taken (none) or "3/6 taken". Nothing when `total` is 0.
   */
  share?: { done: number; total: number };
}

/**
 * A choice of one, drawn as a row of small cards under a page's toolbar instead of a dropdown (2026-12-26, the owner: "drop down ki jgh niche
 * cards do jisse m selct kru class ko"): Student, Teacher and Staff attendance pick their class or department here. The card picked has the
 * blue ring; a click on another picks it. `size="sm"` is the lighter row of sections under the classes.
 */
export function PickCards({ label, cards, value, onChange, size = "md" }: { label: string; cards: readonly PickCard[]; value: string; onChange: (value: string) => void; size?: "md" | "sm" }) {
  const id = useId();
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("grid gap-2", size === "md" ? "grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8" : "grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-12")}
    >
      {cards.map((card, at) => {
        const on = card.value === value;
        const share = card.share && card.share.total > 0 ? card.share : null;
        const status = share ? `${share.done} of ${share.total} marked` : card.status;
        const said = status ? `${id}-${at}` : undefined;
        // The tag (2026-12-26, the owner: "red aur green color ajeeb h ... ek tag lag do"): Taken, Not taken, or how many of how many.
        const tag = share
          ? share.done === share.total
            ? { text: "Taken", look: "bg-success-soft text-success ring-success-line" }
            : share.done === 0
              ? { text: "Not taken", look: "bg-danger-soft text-danger ring-danger-line" }
              : { text: `${share.done}/${share.total} taken`, look: "bg-warning-soft text-warning ring-warning-line" }
          : card.tone === "done"
            ? { text: "Taken", look: "bg-success-soft text-success ring-success-line" }
            : card.tone === "due"
              ? { text: "Not taken", look: "bg-danger-soft text-danger ring-danger-line" }
              : null;
        return (
          <Fragment key={card.value || "__all__"}>
          <button
            type="button"
            aria-pressed={on}
            aria-describedby={said}
            title={status}
            onClick={() => onChange(card.value)}
            className={cn(
              "relative min-w-0 rounded-xl border text-left shadow-card transition-all duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
              size === "md" ? "px-3 py-2.5" : "px-3 py-1.5",
              on ? "border-primary bg-primary-soft ring-2 ring-primary" : "border-border bg-surface hover:-translate-y-0.5 hover:border-primary/40"
            )}
          >
            {/* The name on the left, the small tag on the right of the same line (2026-12-26, the owner). */}
            <span className="flex min-w-0 items-center justify-between gap-1.5">
              <span className={cn("min-w-0 truncate font-bold", size === "md" ? "text-sm" : "text-[13px]", on ? "text-primary-deep" : "text-foreground")}>{card.label}</span>
              {tag && (
                <span aria-hidden className={cn("shrink-0 whitespace-nowrap rounded-full px-1.5 py-px text-[10px] font-bold leading-4 ring-1 ring-inset", tag.look)}>
                  {tag.text}
                </span>
              )}
            </span>
            {card.hint && <span className={cn("block truncate text-xs", on ? "text-primary-deep/80" : "text-foreground-muted")}>{card.hint}</span>}
          </button>
          {/* Outside the button, so the card's name stays the class's name; a screen reader hears it as the card's description. */}
          {said && (
            <span id={said} className="sr-only">
              {status}
            </span>
          )}
          </Fragment>
        );
      })}
    </div>
  );
}
