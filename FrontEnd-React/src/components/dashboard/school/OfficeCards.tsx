import { Link } from "react-router";
import { ChevronRight, GraduationCap, PieChart } from "lucide-react";
import type { SchoolOffice } from "../../../types";
import { changeOf } from "../../../utils/dashboardOffice";
import { percentChange } from "../../../utils/dashboardRange";
import { rupees } from "../../../utils/fees";
import { cn } from "../../../utils/helpers";
import { SERIES } from "../charts/palette";
import { pctOf } from "../charts/pct";
import { DashCard } from "./DashCard";

const viewLink = (to: string) => (
  <Link to={to} className="font-semibold text-primary hover:underline">
    View →
  </Link>
);

/** Everything that went out on the days picked, by head; the lines add up to the total under them. */
export function SpentOnCard({ money, description, link }: { money: NonNullable<SchoolOffice["money"]>; description: string; link: string | null }) {
  const max = Math.max(...money.spentOn.map((l) => l.amount), 0);
  return (
    <DashCard title="Where the money went" description={description} icon={<PieChart className="size-4" />} aside={link && viewLink(link)}>
      {money.spentOn.length === 0 ? (
        <p className="flex min-h-32 items-center justify-center text-sm text-foreground-muted">Nothing spent</p>
      ) : (
        <>
          <ul className="space-y-2.5">
            {money.spentOn.map((l) => (
              <li key={l.head} className="text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-foreground-muted" title={l.head}>
                    {l.head}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{rupees(l.amount)}</span>
                </div>
                <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-surface-muted">
                  <span className="grow-x block h-1.5 rounded-full" style={{ width: `${pctOf(l.amount, max)}%`, backgroundColor: SERIES[1] }} />
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex justify-between border-t border-border pt-3 text-sm font-semibold">
            <span>Total out</span>
            <span className="tabular-nums">{rupees(money.totals.out)}</span>
          </p>
        </>
      )}
    </DashCard>
  );
}

/**
 * Admission of the days picked, as one line of steps: families who asked (inquiries), inquiries that ended in admission, and every student
 * admitted (by the desk or not). Each against the same number of days before. A person who may not see the inquiries sees the new students only.
 */
export function AdmissionCard({
  inquiries,
  students,
  description,
  versus,
  links,
}: {
  inquiries: NonNullable<SchoolOffice["inquiries"]> | null;
  students: { admitted: number; admittedBefore: number };
  description: string;
  versus: string;
  links: { inquiries: string | null; students: string | null };
}) {
  const steps = [
    ...(inquiries
      ? [
          { label: "Inquiries", now: inquiries.asked, before: inquiries.askedBefore, to: links.inquiries },
          { label: "Admitted from inquiry", now: inquiries.admitted, before: inquiries.admittedBefore, to: links.inquiries },
        ]
      : []),
    { label: "New students", now: students.admitted, before: students.admittedBefore, to: links.students },
  ];
  return (
    <DashCard title="Admission" description={description} icon={<GraduationCap className="size-4" />}>
      <ol className="space-y-2">
        {steps.map((s, i) => {
          const trend = changeOf(percentChange(s.now, s.before));
          const body = (
            <>
              <span className="min-w-0 flex-1">
                <span className="block text-caption-subtle">{s.label}</span>
                <span className="block text-xs text-foreground-muted">
                  {trend && <span className={cn("font-semibold", trend.tone === "good" ? "text-success" : trend.tone === "bad" ? "text-danger" : "text-foreground-muted")}>{trend.text} </span>}
                  {s.before} {versus}
                </span>
              </span>
              <span className="text-2xl font-bold tabular-nums text-foreground">{s.now}</span>
              {s.to && <ChevronRight aria-hidden className="size-4 shrink-0 text-foreground-muted" />}
            </>
          );
          const frame = cn("flex items-center gap-3 rounded-xl border border-border px-3 py-2.5", i === steps.length - 1 && "bg-primary-soft/60");
          return (
            <li key={s.label} aria-label={`${s.label}: ${s.now}`}>
              {s.to ? (
                <Link to={s.to} className={cn(frame, "transition-colors hover:border-primary/40")}>
                  {body}
                </Link>
              ) : (
                <div className={frame}>{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </DashCard>
  );
}
