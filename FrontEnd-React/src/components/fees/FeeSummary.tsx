import type { LucideIcon } from "lucide-react";
import { CalendarRange, CircleCheck, DoorOpen, Layers, IndianRupee, ReceiptText, Users } from "lucide-react";
import { PLAN_TYPES } from "../../constants/fees";
import type { ClassFees, StudentType } from "../../types";
import { countWords, dayInIndia, rupees, sumOf } from "../../utils/fees";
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

/** When somebody changed a fee last. Fees that came along from the session before were changed by nobody. */
function lastUpdated(classes: ClassFees[]) {
  const latest = classes.filter((c) => c.updatedAt && !c.sameAs).sort((a, b) => b.updatedAt!.localeCompare(a.updatedAt!))[0];
  if (latest) return { value: dayInIndia(latest.updatedAt!), hint: latest.updatedBy ? `by ${latest.updatedBy}` : undefined };
  const from = classes.find((c) => c.sameAs)?.sameAs;
  return from ? { value: "Not yet", hint: `Same as ${from}` } : { value: "Never" };
}

/** The four cards over the fees: for every class, or for the one chosen, in the money of the open tab's students. */
export function FeeSummary({ classes, klass, who }: { classes: ClassFees[]; klass: ClassFees | null; who: StudentType }) {
  const totalOf = (c: ClassFees) => (who === "old" ? c.totals.existingStudent : c.totals.newStudent);
  const student = who === "old" ? "An old student" : "A new student";
  let cards: React.ReactNode;
  if (klass) {
    // The class in the order of its page (2026-12-07): at admission, the yearly fee and how it is paid, the separate fees, then the total.
    const way = PLAN_TYPES.find((t) => t.value === klass.plan?.type)?.label;
    const separate = klass.items.filter((i) => i.group === "separate").length;
    cards = (
      <>
        <SummaryCard icon={DoorOpen} tone="orange" label="At admission" value={rupees(sumOf(klass, "admission", who))} hint="Paid once" />
        <SummaryCard icon={CalendarRange} tone="blue" label="Yearly fee" value={rupees(who === "old" ? klass.totals.oldYearly : klass.totals.yearly)} hint={way ? `${way}${klass.plan && klass.plan.type !== "anytime" ? `, ${countWords(klass.plan.instalments.length, "instalment")}` : ""}` : "How it is paid: not chosen"} />
        <SummaryCard icon={ReceiptText} tone="green" label="Separate fees" value={rupees(sumOf(klass, "separate", who))} hint={separate > 0 ? countWords(separate, "fee") : "None"} />
        <SummaryCard icon={IndianRupee} tone="purple" label="Total annual fee" value={rupees(totalOf(klass))} hint={student} />
      </>
    );
  } else {
    const updated = lastUpdated(classes);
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
