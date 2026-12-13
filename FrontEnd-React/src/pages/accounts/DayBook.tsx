import { useState } from "react";
import { useSearchParams } from "react-router";
import { ArrowDownLeft, ArrowUpRight, Banknote, Download, FileDown, Scale } from "lucide-react";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DateRangeControl } from "../../components/ui/DateRangeControl";
import { PageTabs } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { StatCard } from "../../components/ui/StatCard";
import { useToast } from "../../components/ui/toast-context";
import { modeName } from "../../constants/accounts";
import { useDownloadDayBookMutation, useDownloadPaperMutation, useGetDayBookQuery, useGetMoneySummaryQuery } from "../../redux/api/accountsApi";
import type { DateRange, DayBookEntry } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { dashboardPresets } from "../../utils/dashboardRange";
import { rupees } from "../../utils/fees";
import { todayInIndia } from "../../utils/students";

const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";
const TYPE_LABEL: Record<DayBookEntry["type"], string> = { fee: "Fee", refund: "Fee returned", expense: "Expense", salary: "Salary", event: "Event" };
const TYPE_TONE = { fee: "success", refund: "warning", expense: "danger", salary: "info", event: "primary" } as const;

/** Every rupee that came in or went out in the days chosen (fees, money given back, expenses, salary), by mode, with the PDF of each paper; and a summary of the same days. */
export default function DayBook() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "summary" ? "summary" : "book";
  const [range, setRange] = useState<DateRange>(() => {
    const today = todayInIndia();
    return { from: today, to: today };
  });
  const [downloadBook, downloadingBook] = useDownloadDayBookMutation();
  const { push } = useToast();

  async function pdf() {
    try {
      await downloadBook(range).unwrap();
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not make the PDF.");
    }
  }

  const today = todayInIndia();
  return (
    <div className="space-y-5">
      <StudentFormHeader
        title="Day book"
        crumbs={[{ label: "Dashboard", to: "/dashboard" }]}
        actions={
          <Button variant="outline" onClick={() => void pdf()} loading={downloadingBook.isLoading}>
            <Download className="size-4" aria-hidden />
            Day book PDF
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <PageTabs
          label="Day book or summary"
          value={tab}
          onChange={(t) => setParams(t === "summary" ? { tab: "summary" } : {}, { replace: true })}
          tabs={[
            { id: "book", label: "Day book" },
            { id: "summary", label: "Summary" },
          ]}
        />
        <DateRangeControl range={range} onChange={setRange} noFuture today={today} presets={dashboardPresets(today)} className="ml-auto" />
      </div>
      {tab === "summary" ? <SummaryTab range={range} /> : <BookTab range={range} />}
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

function BookTab({ range }: { range: DateRange }) {
  const res = useGetDayBookQuery(range);
  const [download] = useDownloadPaperMutation();
  const { push } = useToast();
  const book = res.data?.data;

  async function paper(e: DayBookEntry) {
    if (!e.paper) return;
    try {
      await download({ kind: e.paper.kind, id: e.paper.id, sub: e.paper.sub, fallbackName: `${e.number || "paper"}.pdf` }).unwrap();
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not make the PDF.");
    }
  }

  if (res.isLoading) return <Skeleton className="h-48 rounded-2xl" />;
  if (!book) return <Failed error={res.error} retry={() => res.refetch()} what="day book" />;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Money in" value={rupees(book.totals.in)} icon={ArrowDownLeft} tone="success" hint={book.totals.events ? `Fees ${rupees(book.totals.fees)}, events ${rupees(book.totals.events)}` : `Fees ${rupees(book.totals.fees)}`} />
        <StatCard label="Money out" value={rupees(book.totals.out)} icon={ArrowUpRight} tone="danger" hint={`Expenses ${rupees(book.totals.expenses)}, salary ${rupees(book.totals.salary)}`} />
        <StatCard label="Net" value={rupees(book.totals.net)} icon={Scale} tone={book.totals.net >= 0 ? "primary" : "warning"} />
        <StatCard label="Cash in hand" value={rupees(book.cashInHand)} icon={Banknote} tone="info" hint="Cash in minus cash out" />
      </div>

      {book.byMode.length > 0 && (
        <Card className="overflow-x-auto">
          <table aria-label="By how it was paid" className="w-full min-w-[28rem] border-collapse text-sm">
            <thead className="border-b border-border bg-background">
              <tr>
                {["Paid by", "In", "Out"].map((h) => (
                  <th key={h} scope="col" className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {book.byMode.map((m) => (
                <tr key={m.mode} className="border-t border-surface-muted first:border-t-0">
                  <td className="px-4 py-2.5 font-medium">{m.label}</td>
                  <td className="px-4 py-2.5 text-success">{m.in ? rupees(m.in) : "-"}</td>
                  <td className="px-4 py-2.5 text-danger">{m.out ? rupees(m.out) : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {book.entries.length === 0 ? (
        <StudentsNotice icon={Banknote} tone="primary" title="No money moved in these days" />
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table aria-label="Day book" className="w-full min-w-[56rem] border-collapse text-sm">
              <thead className="border-b border-border bg-background">
                <tr>
                  {["Date", "Type", "Details", "Paid by", "In", "Out", ""].map((h, i) => (
                    <th key={i} scope="col" className={TH}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {book.entries.map((e, i) => (
                  <tr key={`${e.number}-${i}`} className="border-t border-surface-muted align-middle first:border-t-0">
                    <td className="whitespace-nowrap px-4 py-3">{formatDay(e.date)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={TYPE_TONE[e.type]}>{TYPE_LABEL[e.type]}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <span className="block font-medium">{e.title}</span>
                      <span className="block text-xs text-foreground-muted">{[e.number, e.detail, e.by].filter(Boolean).join(" · ")}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-foreground-secondary">{modeName(e.mode)}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-success">{e.in ? rupees(e.in) : ""}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-danger">{e.out ? rupees(e.out) : ""}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {e.paper && (
                        <Button variant="ghost" size="sm" aria-label={`Download ${e.number || e.title}`} onClick={() => void paper(e)}>
                          <FileDown className="size-4" aria-hidden />
                          Download
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {book.truncated && <p className="text-sm text-foreground-muted">Only the first {book.entries.length} lines are shown. Choose fewer days to see all {book.count}.</p>}
        </>
      )}
    </>
  );
}

function SummaryTab({ range }: { range: DateRange }) {
  const res = useGetMoneySummaryQuery(range);
  const s = res.data?.data;
  if (res.isLoading) return <Skeleton className="h-48 rounded-2xl" />;
  if (!s) return <Failed error={res.error} retry={() => res.refetch()} what="summary" />;
  const List = ({ title, rows }: { title: string; rows: { label: string; value: string; sub?: string }[] }) => (
    <Card className="overflow-hidden">
      <h2 className="border-b border-border px-4 py-3 text-sm font-bold">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-4 py-5 text-sm text-foreground-muted">Nothing in these days</p>
      ) : (
        <ul>
          {rows.map((r) => (
            <li key={r.label} className="flex items-center justify-between gap-3 border-t border-surface-muted px-4 py-2.5 text-sm first:border-t-0">
              <span>
                {r.label}
                {r.sub && <span className="block text-xs text-foreground-muted">{r.sub}</span>}
              </span>
              <span className="font-semibold">{r.value}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Money in" value={rupees(s.totals.in)} icon={ArrowDownLeft} tone="success" />
        <StatCard label="Money out" value={rupees(s.totals.out)} icon={ArrowUpRight} tone="danger" />
        <StatCard label="Net" value={rupees(s.totals.net)} icon={Scale} tone={s.totals.net >= 0 ? "primary" : "warning"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <List title="Fees taken, by who took them" rows={s.collectedBy.map((c) => ({ label: c.name, value: rupees(c.amount) }))} />
        <List title="Expenses, by head" rows={s.expensesByHead.map((h) => ({ label: h.head, value: rupees(h.amount), sub: `${h.count} ${h.count === 1 ? "bill" : "bills"}` }))} />
        <List title="Month by month" rows={s.months.map((m) => ({ label: m.month, value: rupees(m.net), sub: `In ${rupees(m.in)}, out ${rupees(m.out)}` }))} />
        <List title="By how it was paid" rows={s.byMode.map((m) => ({ label: m.label, value: rupees(m.in - m.out), sub: `In ${rupees(m.in)}, out ${rupees(m.out)}` }))} />
      </div>
    </>
  );
}
