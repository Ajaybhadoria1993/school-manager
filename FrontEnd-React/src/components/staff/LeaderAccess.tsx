import { ShieldCheck } from "lucide-react";
import type { LeaderOptions } from "../../types";
import { toggled } from "../../utils/permissions";
import { AllBox, GroupBox } from "../permissions/GroupBox";
import { FormCard } from "../students/form/FormCard";

/**
 * What a Chairman, Director, Principal or Vice principal may do, ticked while they are added (2026-12-14, the owner): everything to begin
 * with; unticking a box takes that away from this one person. The school's subscription is asked by itself, off to begin with, and only by
 * someone who has it.
 */
export function LeaderAccess({
  options,
  ticked,
  onChange,
  subscription,
  onSubscription,
}: {
  options: LeaderOptions;
  ticked: string[];
  onChange: (ticked: string[]) => void;
  subscription: boolean;
  onSubscription: (on: boolean) => void;
}) {
  const keys = options.groups.flatMap((g) => g.items.map((i) => i.key));
  const count = keys.filter((k) => ticked.includes(k)).length;
  const set = (changed: readonly string[], on: boolean) =>
    onChange(changed.reduce((list, key) => toggled(list, key, on), ticked).filter((k) => keys.includes(k)));

  return (
    <FormCard
      index={3}
      icon={ShieldCheck}
      tone="primary"
      title="Access"
      action={
        <label className="flex cursor-pointer items-center gap-2 self-center text-sm font-semibold text-foreground">
          <span className="text-xs tabular-nums text-foreground-muted">
            {count}/{keys.length}
          </span>
          <AllBox label="All access" count={count} total={keys.length} onChange={(on) => set(keys, on)} />
          All access
        </label>
      }
    >
      {options.subscription && (
        <label className="mb-4 flex cursor-pointer items-center gap-2.5 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-foreground">
          <input type="checkbox" checked={subscription} onChange={(e) => onSubscription(e.target.checked)} className="size-4 shrink-0 cursor-pointer rounded border-border accent-[var(--color-primary)]" />
          Subscription: see the plan and pay
        </label>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {options.groups.map((group) => (
          <GroupBox key={group.key} group={group} ticked={ticked} canChange onSet={set} />
        ))}
      </div>
    </FormCard>
  );
}
