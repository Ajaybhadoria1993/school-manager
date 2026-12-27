import { LayoutGrid, List } from "lucide-react";
import { cn } from "../../utils/helpers";
import { WithTip } from "./Hint";

export type ListView = "table" | "grid";

/** The List / Grid switch at the right of a list's toolbar (Students, Teachers): it only changes how the answer is drawn. */
export function ViewSwitch({ label, noun, value, onChange }: { label: string; noun: string; value: ListView; onChange: (view: ListView) => void }) {
  const views: { value: ListView; label: string; icon: typeof List; tip: string }[] = [
    { value: "table", label: "List", icon: List, tip: `A table: one row for each ${noun}.` },
    { value: "grid", label: "Grid", icon: LayoutGrid, tip: `Cards: a colourful card for each ${noun}.` },
  ];
  return (
    <div role="group" aria-label={label} className="ml-auto flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5">
      {views.map((view) => (
        <WithTip key={view.value} tip={view.tip}>
          <button
            type="button"
            aria-pressed={value === view.value}
            onClick={() => onChange(view.value)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
              value === view.value ? "bg-primary-soft text-primary-deep" : "text-foreground-muted hover:bg-background hover:text-foreground"
            )}
          >
            <view.icon className="size-4" aria-hidden />
            {view.label}
          </button>
        </WithTip>
      ))}
    </div>
  );
}
