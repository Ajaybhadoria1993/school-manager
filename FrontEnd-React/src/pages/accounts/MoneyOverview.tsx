import { useState } from "react";
import { Link } from "react-router";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Clock, Scale } from "lucide-react";
import { PrintButtons } from "../../components/print/PrintButtons";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DateRangeControl } from "../../components/ui/DateRangeControl";
import { Skeleton } from "../../components/ui/Skeleton";
import { useFeatureOff } from "../../features/featureFlags";
import { StatCard } from "../../components/ui/StatCard";
import { useCan } from "../../hooks/useCan";
import { useGetMoneySummaryQuery } from "../../redux/api/accountsApi";
import { useGetStudentFeesQuery } from "../../redux/api/feesApi";
import type { DateRange } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { dashboardPresets, rangeFor } from "../../utils/dashboardRange";
import { classFeesSheet } from "../../utils/sheets/fees";
import { duesTotal } from "../../utils/dues";
import { rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";

const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";
const TD = "whitespace-nowrap px-4 py-2.5";
/** Numbers stand under each other, at the right of their column. */
const NUM = "text-right tabular-nums";

/**
 * The school's money in one place: what came in and went out in the days chosen (with where it went: salary, electricity and the other
 * heads), and what parents still have to pay this session, class by class, which can be printed or downloaded (2027-01-02).
 */
export default function MoneyOverview() {
  const today = todayInIndia();
  const [range, setRange] = useState<DateRange>(() => ({ from: rangeFor("month", today).from, to: today }));
  const can = useCan();
  // The dues are the fee list's numbers: the server gives it to whoever may collect or manage fees, not to "fees.view" alone.
  const feesOff = useFeatureOff("fees");
  const dues = !feesOff && can("fees.collect", "fees.manage");
  return (
    <div className="space-y-5">
      <StudentFormHeader
        title="Money overview"
        crumbs={[{ label: "Dashboard", to: "/dashboard" }]}
        actions={<DateRangeControl range={range} onChange={setRange} noFuture today={today} presets={dashboardPresets(today)} />}
      />
      <Flow range={range} />
      {dues && <Dues />}
    </div>
  );
}

function Failed({ error, retry, what }: { error: unknown; retry: () => void; what: string }) {
  return (
    <Card className="flex flex-col items-center gap-3 py-10 text-center">
      <p className="text-sm text-danger">{getApiError(error)?.message ?? `Could not load the ${what}.`}</p>
      <Button variant="outline" onClick={retry}>
        Try again
      </Button>
    </Card>
  );
}

function Heads({ title, rows }: { title: string; rows: { label: string; amount: number }[] }) {
  const shown = rows.filter((r) => r.amount !== 0);
  return (
    <Card className="overflow-hidden">
      <h2 className="border-b border-border px-4 py-3 text-sm font-bold">{title}</h2>
      {shown.length === 0 ? (
        <p className="px-4 py-5 text-sm text-foreground-muted">Nothing in these days</p>
      ) : (
        <ul aria-label={title}>
          {shown.map((r) => (
            <li key={r.label} className="flex items-center justify-between gap-3 border-t border-surface-muted px-4 py-2.5 text-sm first:border-t-0">
              <span>{r.label}</span>
              <span className="font-semibold">{rupees(r.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Flow({ range }: { range: DateRange }) {
  const res = useGetMoneySummaryQuery(range);
  // Only the days now chosen: another range's totals are never shown under these dates.
  const s = res.currentData?.data;
  if (!s && res.isFetching) return <Skeleton className="h-48 rounded-2xl" />;
  if (!s) return <Failed error={res.error} retry={() => res.refetch()} what="money" />;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Money in" value={rupees(s.totals.in)} icon={ArrowDownLeft} tone="success" />
        <StatCard label="Money out" value={rupees(s.totals.out)} icon={ArrowUpRight} tone="danger" />
        <StatCard label="Balance" value={rupees(s.totals.net)} icon={Scale} tone={s.totals.net >= 0 ? "primary" : "warning"} hint="Money in minus money out" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Heads
          title="Where the money came from"
          rows={[
            { label: "Fees", amount: s.totals.fees },
            { label: "Events and functions", amount: s.totals.events },
          ]}
        />
        <Heads
          title="Where the money went"
          rows={[{ label: "Salary", amount: s.totals.salary }, ...s.expensesByHead.map((h) => ({ label: h.head, amount: h.amount })), { label: "Fees given back", amount: s.totals.refunds }]}
        />
      </div>
    </>
  );
}

function Dues() {
  const res = useGetStudentFeesQuery({});
  const data = res.data?.data;
  if (res.isLoading) return <Skeleton className="h-48 rounded-2xl" />;
  if (!data) return <Failed error={res.error} retry={() => res.refetch()} what="fees still to come" />;
  const { summary, classes, year } = data;
  const all = duesTotal(classes);
  return (
    <section aria-label="Fees still to come from parents" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">{`Fees still to come from parents${year ? `, ${year.name}` : ""}`}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {classes.length > 0 && (
            <PrintButtons make={() => [classFeesSheet(data)]} />
          )}
          <Link
            to="/fees/students"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-primary/30 bg-surface px-3 text-sm font-semibold text-primary-deep transition-colors hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
          >
            See student by student
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Still to pay" value={rupees(summary.due)} icon={Clock} tone="warning" hint={`Paid so far ${rupees(summary.paid)} of ${rupees(summary.total)}`} />
        <StatCard label="Due now" value={rupees(summary.dueNow)} icon={Clock} tone="danger" hint={summary.late ? `${rupees(summary.late)} is late` : summary.previousDue > 0 ? "Nothing from this session is late" : "Nothing is late"} />
        <StatCard label="From earlier years" value={rupees(summary.previousDue)} icon={Clock} tone="info" />
      </div>
      {classes.length > 0 && (
        <Card className="overflow-x-auto">
          <table aria-label="Fees by class" className="w-full min-w-[36rem] border-collapse text-sm">
            <thead className="border-b border-border bg-background">
              <tr>
                {["Class", "Students", "Total fee", "Paid", "Still to pay", "Due now"].map((h, i) => (
                  <th key={h} scope="col" className={cn(TH, i > 0 && "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {classes.map((c) => (
                <tr key={c.id} className="border-t border-surface-muted first:border-t-0">
                  <td className={`${TD} font-medium`}>{c.name}</td>
                  <td className={cn(TD, NUM)}>{c.students}</td>
                  <td className={cn(TD, NUM)}>{rupees(c.total)}</td>
                  <td className={cn(TD, NUM, "text-success")}>{rupees(c.paid)}</td>
                  <td className={cn(TD, NUM, "font-semibold")}>{rupees(c.due)}</td>
                  <td className={cn(TD, NUM, "text-danger")}>{rupees(c.dueNow)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border bg-background font-bold">
              <tr>
                <th scope="row" className={cn(TD, "text-left font-bold")}>
                  Total
                </th>
                <td className={cn(TD, NUM)}>{all.students}</td>
                <td className={cn(TD, NUM)}>{rupees(all.total)}</td>
                <td className={cn(TD, NUM, "text-success")}>{rupees(all.paid)}</td>
                <td className={cn(TD, NUM)}>{rupees(all.due)}</td>
                <td className={cn(TD, NUM, "text-danger")}>{rupees(all.dueNow)}</td>
              </tr>
            </tfoot>
          </table>
        </Card>
      )}
    </section>
  );
}
