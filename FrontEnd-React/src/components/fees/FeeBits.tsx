import type { StudentType } from "../../types";
import { cn } from "../../utils/helpers";
import { quietButtonClass } from "../ui/Button";
import { ChipPicker } from "../ui/ChipPicker";
import { Field } from "../ui/Field";

/** Whether a change made on the New student or Old student tab is for both kinds of student, or only for the tab's. */
export function WhichStudents({ id, who, both, onChange, hint }: { id: string; who: StudentType; both: boolean; onChange: (both: boolean) => void; hint?: string }) {
  return (
    <Field id={id} label="Which students" quiet hint={hint}>
      <ChipPicker
        label="Which students"
        value={both ? "both" : "only"}
        options={[
          { value: "both", label: "New and old students" },
          { value: "only", label: `Only ${who} students` },
        ]}
        onChange={(v) => onChange(v === "both")}
      />
    </Field>
  );
}

/** A list to tick (the classes fees are copied to, the fees a discount takes off). `notes` puts a few words beside a name. */
export function CheckList({
  items,
  picked,
  onChange,
  label,
}: {
  items: { id: string; name: string; note?: string }[];
  picked: string[];
  onChange: (ids: string[]) => void;
  label: string;
}) {
  const toggle = (id: string) => onChange(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const all = items.length > 0 && items.every((i) => picked.includes(i.id));
  return (
    <div>
      <button type="button" className={cn(quietButtonClass, "mb-2")} onClick={() => onChange(all ? [] : items.map((i) => i.id))}>
        {all ? "Clear all" : "Select all"}
      </button>
      <ul aria-label={label} className="grid max-h-52 gap-1.5 overflow-y-auto rounded-xl border border-border p-2 sm:grid-cols-2">
        {items.map((i) => (
          <li key={i.id}>
            <label className={cn("flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium hover:bg-surface-muted", picked.includes(i.id) && "bg-primary-soft text-primary-deep")}>
              <input type="checkbox" className="size-4 accent-[var(--color-primary)]" aria-label={i.name} checked={picked.includes(i.id)} onChange={() => toggle(i.id)} />
              <span className="min-w-0 truncate">{i.name}</span>
              {i.note && <span className="ml-auto shrink-0 text-xs font-normal text-foreground-muted">{i.note}</span>}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
