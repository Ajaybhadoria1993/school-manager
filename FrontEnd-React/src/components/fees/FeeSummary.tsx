import type { LucideIcon } from "lucide-react";
import { CalendarRange, CircleCheck, Layers, IndianRupee, Users } from "lucide-react";
import { PLAN_TYPES } from "../../constants/fees";
import type { ClassFees, StudentType } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { countWords, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";

const TONES = {
  blue: "bg-[#eef4ff] border-[#d6e4ff] text-[#2563eb]",
  green: "bg-[#ecfdf5] border-[#cdeedd] text-[#059669]",
  orange: "bg-[#fff7ed] border-[#fde3c4] text-[#ea580c]",
  purple: "bg-[#f5f3ff] border-[#e4ddfc] text-[#7c3aed]",
} as const;

/** One coloured card of the summary: an icon, what it is, the figure and a line under it. */
export function SummaryCard({ icon: Icon, label, value, hint, tone }: { icon: LucideIcon; label: string; value: string; hint?: string; tone: keyof typeof TONES }) {
  return (
    <div className={cn("flex items-start gap-3 rounded-2xl border p-4", TONES[tone])}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/80 shadow-sm">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground-secondary">{label}</p>
        <p className="truncate text-xl font-bold text-foreground tabular-nums">{value}</p>
        {hint && <p className="text-xs font-semibold">{hint}</p>}
      </div>
    </div>
  );
}

/** "2026-11-28T08:30:00Z" -> its day in India, as the app writes days ("28 Nov 2026"). */
const dayInIndia = (iso: string) => formatDay(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso)));

function lastUpdated(classes: ClassFees[]) {
  const latest = classes.filter((c) => c.updatedAt).sort((a, b) => b.updatedAt!.localeCompare(a.updatedAt!))[0];
  return latest ? { value: dayInIndia(latest.updatedAt!), hint: latest.updatedBy ? `by ${latest.updatedBy}` : undefined } : { value: "Never" };
}

/** The four cards over the fees: for every class, or for the one chosen, in the money of the open tab's students. */
export function FeeSummary({ classes, klass, who }: { classes: ClassFees[]; klass: ClassFees | null; who: StudentType }) {
  const updated = lastUpdated(klass ? [klass] : classes);
  const totalOf = (c: ClassFees) => (who === "old" ? c.totals.existingStudent : c.totals.newStudent);
  const student = who === "old" ? "An old student" : "A new student";
  let cards: React.ReactNode;
  if (klass) {
    const way = PLAN_TYPES.find((t) => t.value === klass.plan?.type)?.label;
    cards = (
      <>
        <SummaryCard icon={IndianRupee} tone="blue" label="Total annual fee" value={rupees(totalOf(klass))} hint={student} />
        <SummaryCard icon={Layers} tone="green" label="Fee components" value={String(klass.items.length)} hint={`Yearly fee ${rupees(who === "old" ? klass.totals.oldYearly : klass.totals.yearly)}`} />
        <SummaryCard icon={CalendarRange} tone="orange" label="How it is paid" value={way ?? "Not chosen"} hint={klass.plan ? countWords(klass.plan.instalments.length, "instalment") : undefined} />
        <SummaryCard icon={CircleCheck} tone="purple" label="Last updated" value={updated.value} hint={updated.hint} />
      </>
    );
  } else {
    const set = classes.filter((c) => c.items.length > 0);
    const names = new Set(classes.flatMap((c) => c.items.map((i) => i.name.toLowerCase())));
    const totals = set.map(totalOf);
    const low = Math.min(...totals);
    const high = Math.max(...totals);
    cards = (
      <>
        <SummaryCard icon={Users} tone="blue" label="Total classes" value={String(classes.length)} hint={`${set.length} with fees set`} />
        <SummaryCard icon={Layers} tone="green" label="Fee components" value={String(names.size)} hint="Different fees in the school" />
        <SummaryCard icon={IndianRupee} tone="orange" label="Total annual fees" value={set.length === 0 ? "Not set" : low === high ? rupees(low) : `${rupees(low)} – ${rupees(high)}`} hint={`${student}, by class`} />
        <SummaryCard icon={CircleCheck} tone="purple" label="Last updated" value={updated.value} hint={updated.hint} />
      </>
    );
  }
  return (
    <section aria-label="Summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards}
    </section>
  );
}
