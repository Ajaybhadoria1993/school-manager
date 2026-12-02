import { Building2 } from "lucide-react";
import { cn } from "../../utils/helpers";
import { MAX_BRANCHES, defaultBranchName } from "../../utils/branches";

/** The choices of "How many branches?": 1 (the school alone, chosen to begin with) up to MAX_BRANCHES. */
export const BRANCH_COUNTS = Array.from({ length: MAX_BRANCHES }, (_, i) => ({ value: String(i + 1), label: i === 0 ? "1 branch" : `${i + 1} branches` }));

/**
 * One tab per branch, above the boxes that belong to a branch: the branch's name (or "Branch 2" until it has one), and a red dot on a
 * branch that has something to fix, so a problem in a tab that is not open is still seen.
 */
export function BranchTabs({ names, active, onChange, problems = [] }: { names: string[]; active: number; onChange: (index: number) => void; problems?: boolean[] }) {
  return (
    <div role="tablist" aria-label="Branches" className="flex flex-wrap gap-2">
      {names.map((name, i) => {
        const selected = i === active;
        return (
          <button
            key={i}
            type="button"
            role="tab"
            id={`branch-tab-${i}`}
            aria-selected={selected}
            onClick={() => onChange(i)}
            className={cn(
              "relative inline-flex h-10 max-w-[16rem] cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition-colors",
              selected ? "border-primary bg-primary text-primary-foreground shadow-card" : "border-white bg-white/90 text-foreground shadow-raised hover:border-primary/40"
            )}
          >
            <Building2 className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{name.trim() || defaultBranchName(i)}</span>
            {problems[i] && (
              <span className="size-2 shrink-0 rounded-full bg-danger" role="img" aria-label="Has something to fix" />
            )}
          </button>
        );
      })}
    </div>
  );
}
