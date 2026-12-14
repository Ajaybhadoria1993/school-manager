import { useEffect, useRef } from "react";
import {
  Backpack,
  BookOpenText,
  Bus,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarMinus,
  ClipboardList,
  FileText,
  HeartHandshake,
  LayoutDashboard,
  MailCheck,
  MailOpen,
  School,
  ShieldCheck,
  UserCog,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "../../utils/helpers";

/** Each group's icon, the same as its page's in the menu where it has one. */
const GROUP_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  students: Backpack,
  teachers: UsersRound,
  staff: UserCog,
  attendance: CalendarCheck2,
  leaves: MailCheck,
  staffleaves: CalendarMinus,
  classwork: BookOpenText,
  exams: ClipboardList,
  timetable: CalendarClock,
  school: School,
  transport: Bus,
  fees: Wallet,
  documents: FileText,
  letters: MailOpen,
  calendar: CalendarDays,
  child: HeartHandshake,
};

/** A box that shows a dash while some but not all of what it stands for is ticked. */
export function AllBox({ label, count, total, disabled, onChange }: { label: string; count: number; total: number; disabled?: boolean; onChange: (on: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const all = count === total;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = count > 0 && !all;
  }, [count, all]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={all}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
      className="size-4 shrink-0 cursor-pointer rounded border-border accent-[var(--color-primary)]"
    />
  );
}

/** One part of the app: its icon and name, how many of its boxes are ticked, All, and its boxes (Permissions, and Add staff's access). */
export function GroupBox({
  group,
  ticked,
  canChange,
  onSet,
}: {
  group: { key: string; label: string; items: { key: string; label: string }[] };
  ticked: readonly string[];
  canChange: boolean;
  onSet: (keys: readonly string[], on: boolean) => void;
}) {
  const Icon = GROUP_ICONS[group.key] ?? ShieldCheck;
  const keys = group.items.map((i) => i.key);
  const count = keys.filter((k) => ticked.includes(k)).length;

  return (
    <fieldset aria-label={group.label} className={cn("rounded-xl border px-4 pb-3 pt-3", count > 0 ? "border-primary/30 bg-primary-soft/30" : "border-border")}>
      <div className="mb-2 flex items-center justify-between gap-3 border-b border-border/70 pb-2.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", count > 0 ? "bg-primary-soft text-primary-deep" : "bg-surface-muted text-foreground-muted")}>
            <Icon className="size-4" aria-hidden />
          </span>
          <span className="truncate text-sm font-semibold text-foreground">{group.label}</span>
        </span>
        <span className="flex shrink-0 items-center gap-3">
          <span className="text-xs font-semibold tabular-nums text-foreground-muted">
            {count}/{keys.length}
          </span>
          {keys.length > 1 && (
            <label className={cn("flex items-center gap-1.5 text-xs font-semibold text-foreground-muted", canChange ? "cursor-pointer" : "cursor-default")}>
              <AllBox label={`All of ${group.label}`} count={count} total={keys.length} disabled={!canChange} onChange={(on) => onSet(keys, on)} />
              All
            </label>
          )}
        </span>
      </div>
      <ul className="space-y-0.5">
        {group.items.map((item) => (
          <li key={item.key}>
            <label className={cn("flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm", canChange ? "cursor-pointer hover:bg-surface-muted" : "cursor-default")}>
              <input
                type="checkbox"
                checked={ticked.includes(item.key)}
                disabled={!canChange}
                onChange={(e) => onSet([item.key], e.target.checked)}
                className="mt-0.5 size-4 shrink-0 cursor-pointer rounded border-border accent-[var(--color-primary)]"
              />
              <span className="text-foreground">{item.label}</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
