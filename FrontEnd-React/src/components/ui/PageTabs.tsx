import { useRef, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../utils/helpers";
import { useTrailTab } from "../layout/trailContext";

export interface PageTab<T extends string = string> {
  id: T;
  label: string;
  /** A number after the name (0 is shown); left out, there is none. */
  count?: number;
  /** A small icon before the name (hidden from a screen reader: the name says it). */
  icon?: LucideIcon;
}

/**
 * The tabs of a page (2026-11-22, the reference pictures): side by side under the page's title, the open one with an orange bar under it and
 * every tab with its count. They are tabs of ONE page, not links to other pages: the caller keeps which one is open (in the address, so a
 * reload and the back button keep it) and shows what belongs to it. Only the open tab is a stop of the Tab key; the arrow keys move to the
 * next and the one before (the last follows the first).
 */
export function PageTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  className,
  variant = "line",
  accent = "orange",
}: {
  /** What the tabs choose between, for a screen reader ("Which students to show"). */
  label: string;
  /**
   * `line` (the default): side by side over a thin line, the open one with an orange bar. `card` (2026-11-23, the School timings reference): the tabs
   * share a white card, each as wide as the others with its icon, the open one blue with a blue bar under it. `pill` (2026-12-05, a teacher's
   * My class): side by side in a grey holder, the open one a white pill with the orange bar.
   */
  variant?: "line" | "card" | "pill";
  /** The colour of the bar under the open `line` tab: the app's orange, or the primary blue (the Exam timetable's reference, 2026-12-09). */
  accent?: "orange" | "blue";
  tabs: readonly PageTab<T>[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const row = useRef<HTMLDivElement>(null);
  // The open tab is the last step of the trail under the top bar.
  useTrailTab(tabs.find((tab) => tab.id === value)?.label, row);

  function move(from: number, step: number) {
    const next = (from + step + tabs.length) % tabs.length;
    onChange(tabs[next].id);
    buttons.current[next]?.focus();
  }

  function onKeyDown(event: KeyboardEvent, index: number) {
    if (event.key === "ArrowRight") move(index, 1);
    else if (event.key === "ArrowLeft") move(index, -1);
    else return;
    event.preventDefault();
  }

  return (
    <div
      ref={row}
      role="tablist"
      aria-label={label}
      className={cn(
        "flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        variant === "card" ? "rounded-[var(--radius-card)] border border-border bg-surface p-1 shadow-card" : variant === "pill" ? "w-fit max-w-full rounded-xl bg-border/60 p-1" : "border-b border-border",
        className
      )}
    >
      {tabs.map((tab, index) => {
        const open = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              buttons.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={open}
            tabIndex={open ? 0 : -1}
            onClick={() => {
              if (!open) onChange(tab.id);
            }}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              // The bar under the open tab is always there and grows from its middle (2026-11-23: it appeared at once, a jerk).
              "relative inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap px-3 text-sm font-semibold transition-colors after:absolute after:rounded-full after:transition-transform after:duration-200 motion-reduce:after:transition-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
              variant === "pill"
                ? cn(
                    "h-10 rounded-lg px-5 after:inset-x-4 after:bottom-0 after:h-[3px] after:bg-orange",
                    open ? "bg-surface text-foreground shadow-card after:scale-x-100" : "text-foreground-muted after:scale-x-0 hover:text-foreground"
                  )
                : variant === "card"
                ? cn(
                    "h-10 min-w-fit flex-1 justify-center rounded-lg",
                    open
                      ? "bg-primary-soft/60 text-primary-deep after:inset-x-4 after:bottom-0.5 after:h-[2.5px] after:scale-x-100 after:bg-primary"
                      : "text-foreground-muted after:inset-x-4 after:bottom-0.5 after:h-[2.5px] after:scale-x-0 after:bg-primary hover:bg-background hover:text-foreground"
                  )
                : cn(
                    "h-11 rounded-t-lg after:inset-x-2 after:bottom-0 after:h-[3px]",
                    accent === "blue" ? "after:bg-primary" : "after:bg-orange",
                    open ? cn(accent === "blue" ? "text-primary-deep" : "text-foreground", "after:scale-x-100") : "text-foreground-muted after:scale-x-0 hover:text-foreground"
                  ),
            )}
          >
            {tab.icon && <tab.icon className="size-4" aria-hidden />}
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold leading-none", open ? "bg-orange-soft text-foreground" : "bg-surface-muted text-foreground-muted")}>
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
