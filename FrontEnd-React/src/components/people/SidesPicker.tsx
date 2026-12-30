import { useMedium } from "../../hooks/useMedium";
import { cn } from "../../utils/helpers";

/** One board or branch with its box. */
export function SideBox({ id, name, checked, disabled = false, onChange }: { id: string; name: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex items-center gap-3 rounded-lg border px-3.5 py-2.5 transition-colors",
        checked ? "border-primary/40 bg-primary/5" : "border-border bg-surface",
        disabled ? "opacity-60" : "cursor-pointer hover:bg-background"
      )}
    >
      <input id={id} type="checkbox" className="size-4 shrink-0 accent-[var(--color-primary)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="text-sm font-semibold text-foreground">{name}</span>
    </label>
  );
}

/**
 * "Also works in" (2026-12-05), in Add teacher and Add staff: the school's other boards and branches, for a person who works in more than one
 * with one login. Only the school admin chooses, and only a school with more than one has it. It needs login access: without it the boxes are
 * off. The board that is open is where the person is being added, so it is not a choice.
 */
export function SidesPicker({ value, onChange, login, className }: { value: string[]; onChange: (next: string[]) => void; login: boolean; className?: string }) {
  const { mediums, current, isAdmin } = useMedium();
  const others = mediums.filter((m) => m.id !== current?.id);
  if (!isAdmin || others.length === 0) return null;

  return (
    <fieldset className={className}>
      <legend className="mb-2 text-sm font-semibold text-foreground">
        Also works in <span className="font-normal text-foreground-muted">{login ? "(optional)" : "(needs login access)"}</span>
      </legend>
      <div className="flex flex-wrap gap-2.5">
        {others.map((side) => {
          const id = `also-${side.id}`;
          const checked = login && value.includes(side.id);
          const name = side.branch ? `${side.branch.name} · ${side.label}` : side.label;
          return <SideBox key={side.id} id={id} name={name} checked={checked} disabled={!login} onChange={(on) => onChange(on ? [...value, side.id] : value.filter((v) => v !== side.id))} />;
        })}
      </div>
    </fieldset>
  );
}
