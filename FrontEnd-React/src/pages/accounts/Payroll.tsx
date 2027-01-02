import { useState } from "react";
import { useSearchParams } from "react-router";
import { BadgeIndianRupee, ChevronLeft, ChevronRight, GraduationCap, Pencil, RotateCcw, Search, Users, Wallet, WandSparkles } from "lucide-react";
import { PaperActions } from "../../components/accounts/PaperActions";
import { GiveSalaryDialog, PayDialog, ReopenDialog, SalaryDialog, SlipEditDialog, UndoSalaryDialog } from "../../components/accounts/PayrollDialogs";
import { PrintButtons } from "../../components/print/PrintButtons";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { StatCard } from "../../components/ui/StatCard";
import { useToast } from "../../components/ui/toast-context";
import { SALARY_SLIPS_PAUSED } from "../../constants/accounts";
import { useCan } from "../../hooks/useCan";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGenerateMonthMutation, useGetPayMonthQuery, useGetPayPeopleQuery } from "../../redux/api/payrollApi";
import type { PayPerson, Payslip, PersonType } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { monthTitle, shiftMonth } from "../../utils/calendar";
import { rupees } from "../../utils/fees";
import { salarySheet } from "../../utils/sheets/office";
import { todayInIndia } from "../../utils/students";

const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";
const safe = (text: string) => text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Salary of the school's teachers and staff: the slips of a month (made from the attendance and each person's pay set-up), and the set-up itself.
 * While slips are paused (2026-12-07, SALARY_SLIPS_PAUSED) the page is only the set-up: each person's salary and what the school pays a month.
 */
export default function Payroll() {
  const [params, setParams] = useSearchParams();
  const tab = SALARY_SLIPS_PAUSED || params.get("tab") === "setup" ? "setup" : "slips";
  const can = useCan();
  const readOnly = useReadOnlyYear();
  const mayWrite = can("payroll.manage") && !readOnly;

  if (SALARY_SLIPS_PAUSED) {
    return (
      <div className="space-y-5">
        <StudentFormHeader title="Payroll" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
        <SetupTab mayWrite={mayWrite} giving />
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <StudentFormHeader title="Payroll" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <PageTabs
        label="Salary slips or salary set-up"
        value={tab}
        onChange={(t) => setParams(t === "setup" ? { tab: "setup" } : {}, { replace: true })}
        tabs={[
          { id: "slips", label: "Salary slips" },
          { id: "setup", label: "Salary set-up" },
        ]}
      />
      {tab === "setup" ? <SetupTab mayWrite={mayWrite} /> : <SlipsTab mayWrite={mayWrite} />}
    </div>
  );
}

function SlipsTab({ mayWrite }: { mayWrite: boolean }) {
  const thisMonth = todayInIndia().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const res = useGetPayMonthQuery(month);
  const [generate, making] = useGenerateMonthMutation();
  const [paying, setPaying] = useState<Payslip | "all" | null>(null);
  const [editing, setEditing] = useState<Payslip | null>(null);
  const [reopening, setReopening] = useState<Payslip | null>(null);
  const { push } = useToast();
  const data = res.data?.data;

  async function make() {
    try {
      const made = (await generate(month).unwrap()).data;
      const parts = [made.made ? `${made.made} made` : "", made.updated ? `${made.updated} worked out again` : "", made.kept ? `${made.kept} paid ones kept` : ""].filter(Boolean);
      push("success", parts.length ? `Salary slips: ${parts.join(", ")}` : "Nothing new to make");
      if (made.without.length > 0) push("info", `No salary set for: ${made.without.slice(0, 5).join(", ")}${made.without.length > 5 ? ` and ${made.without.length - 5} more` : ""}`);
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not make the slips.");
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" aria-label="Earlier month" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <span className="min-w-36 text-center text-sm font-semibold">{monthTitle(month)}</span>
          <Button variant="outline" size="sm" aria-label="Later month" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
        {mayWrite && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void make()} loading={making.isLoading}>
              <WandSparkles className="size-4" aria-hidden />
              {data && data.items.length > 0 ? "Work out again" : "Make slips"}
            </Button>
            {data && data.totals.draftCount > 0 && (
              <Button onClick={() => setPaying("all")}>
                <Wallet className="size-4" aria-hidden />
                Pay all
              </Button>
            )}
          </div>
        )}
      </div>

      {res.isLoading ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : !data ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the salary slips."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Net salary" value={rupees(data.totals.net)} icon={BadgeIndianRupee} tone="primary" hint={`${data.totals.slips} ${data.totals.slips === 1 ? "slip" : "slips"}`} />
            <StatCard label="Paid" value={rupees(data.totals.paid)} icon={Wallet} tone="success" hint={`${data.totals.paidCount} paid`} />
            <StatCard label="To pay" value={rupees(data.totals.toPay)} icon={Users} tone="warning" hint={`${data.totals.draftCount} not paid`} />
          </div>

          {data.items.length === 0 ? (
            <StudentsNotice icon={BadgeIndianRupee} tone="primary" title={`No salary slips for ${monthTitle(month)}`} actions={mayWrite ? <Button onClick={() => void make()} loading={making.isLoading}>Make slips</Button> : undefined}>
              <p>Slips are made from each person's salary set-up and their attendance this month. Set up the salary of each person first (Salary set-up).</p>
            </StudentsNotice>
          ) : (
            <Card className="overflow-x-auto">
              <table aria-label="Salary slips" className="w-full min-w-[60rem] border-collapse text-sm">
                <thead className="border-b border-border bg-background">
                  <tr>
                    {["Name", "Days", "Gross", "Cut", "Net pay", "Status", ""].map((h, i) => (
                      <th key={i} scope="col" className={TH}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((s) => (
                    <tr key={s.id} className="border-t border-surface-muted align-middle first:border-t-0">
                      <th scope="row" className="px-4 py-3 text-left font-normal">
                        <span className="block font-bold">{s.person.name}</span>
                        <span className="block text-xs text-foreground-muted">
                          {s.person.post} · {s.number}
                        </span>
                      </th>
                      <td className="px-4 py-3 text-foreground-secondary">
                        <span className="block">{s.daysInMonth - s.unpaidDays} paid of {s.daysInMonth}</span>
                        <span className="block text-xs text-foreground-muted">{s.absentDays} absent, {s.leaveDays} leave</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{rupees(s.gross)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-foreground-secondary">{rupees(s.lossOfPay + s.deducted)}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold">{rupees(s.net)}</td>
                      <td className="px-4 py-3">
                        {s.status === "paid" ? <Badge tone="success">Paid {s.paid ? formatDay(s.paid.on) : ""}</Badge> : <Badge tone="warning">Not paid</Badge>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <PaperActions size="sm" kind="salary-slip" id={s.id} fileName={`Salary-slip-${safe(s.person.name)}-${s.month}.pdf`} />
                          {mayWrite && s.status === "draft" && (
                            <>
                              <Button variant="outline" size="sm" aria-label={`Change slip of ${s.person.name}`} onClick={() => setEditing(s)}>
                                <Pencil className="size-4" aria-hidden />
                                Change
                              </Button>
                              <Button size="sm" aria-label={`Pay ${s.person.name}`} onClick={() => setPaying(s)}>
                                Pay
                              </Button>
                            </>
                          )}
                          {mayWrite && s.status === "paid" && (
                            <Button variant="ghost" size="sm" aria-label={`Open slip of ${s.person.name} again`} onClick={() => setReopening(s)}>
                              <RotateCcw className="size-4" aria-hidden />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}

      {paying && <PayDialog slip={paying === "all" ? undefined : paying} month={month} count={data?.totals.draftCount} total={data?.totals.toPay} onClose={() => setPaying(null)} />}
      {editing && <SlipEditDialog slip={editing} onClose={() => setEditing(null)} />}
      {reopening && <ReopenDialog slip={reopening} onClose={() => setReopening(null)} />}
    </>
  );
}

/** `giving`: slips are paused, so a month's salary is given here (a Pay button on each person, Pay all, Undo). */
function SetupTab({ mayWrite, giving = false }: { mayWrite: boolean; giving?: boolean }) {
  const [type, setType] = useState<PersonType | "">("");
  const [show, setShow] = useState<"working" | "left" | "all">("working");
  const [search, setSearch] = useState("");
  const word = useDebouncedValue(search.trim(), 300);
  const [editing, setEditing] = useState<PayPerson | null>(null);
  const thisMonth = todayInIndia().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [paying, setPaying] = useState<PayPerson | "all" | null>(null);
  const [undoing, setUndoing] = useState<{ target: { id: string } | { batch: string }; title: string; detail: string } | null>(null);
  const res = useGetPayPeopleQuery({ q: word, type, show, ...(giving && { month }) });
  const data = res.data?.data;
  const state = giving ? data?.month : undefined;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
          <Input aria-label="Search people" placeholder="Name or employee code" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select
          aria-label="Teachers or staff"
          className="w-44"
          value={type || "all"}
          onChange={(v) => setType(v === "all" ? "" : (v as PersonType))}
          options={[
            { value: "all", label: "Teachers and staff" },
            { value: "teacher", label: "Teachers" },
            { value: "staff", label: "Staff" },
          ]}
        />
        <Select
          aria-label="Working or left"
          className="w-40"
          value={show}
          onChange={(v) => setShow(v as "working" | "left" | "all")}
          options={[
            { value: "working", label: "Working" },
            { value: "left", label: "Left" },
            { value: "all", label: "All" },
          ]}
        />
        {giving && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" aria-label="Earlier month" disabled={!!state && month <= state.first} onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <span className="min-w-36 text-center text-sm font-semibold">{monthTitle(month)}</span>
            <Button variant="outline" size="sm" aria-label="Later month" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRight className="size-4" aria-hidden />
            </Button>
            {mayWrite && state && state.due.people > 0 && (
              <Button onClick={() => setPaying("all")}>
                <Wallet className="size-4" aria-hidden />
                Pay all
              </Button>
            )}
          </div>
        )}
      </div>

      {res.isLoading ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : !data ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the people."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : (
        <>
          {/* What the school pays in a month (2026-12-07): the whole school's, whatever the search shows. */}
          {data.totals && (
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard label="Teachers a month" value={rupees(data.totals.teachers.monthly)} icon={GraduationCap} tone="primary" hint={`${data.totals.teachers.people} ${data.totals.teachers.people === 1 ? "teacher" : "teachers"}`} />
              <StatCard label="Staff a month" value={rupees(data.totals.staff.monthly)} icon={Users} tone="warning" hint={`${data.totals.staff.people} staff`} />
              <StatCard label="Total a month" value={rupees(data.totals.all.monthly)} icon={BadgeIndianRupee} tone="success" hint={`${rupees(data.totals.all.monthly * 12)} a year`} />
            </div>
          )}
          {data.without > 0 && (
            <p className="rounded-xl bg-warning-soft px-4 py-2.5 text-sm font-medium text-warning">
              {data.without} working {data.without === 1 ? "person has" : "people have"} no salary set yet{SALARY_SLIPS_PAUSED ? " and " + (data.without === 1 ? "is" : "are") + " not in the total" : ", so no slip is made for them"}.
            </p>
          )}
          {state && (state.paid.people > 0 || state.due.people > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold">{`${rupees(state.paid.amount)} paid to ${state.paid.people} · ${rupees(state.due.amount)} left for ${state.due.people}`}</p>
              {mayWrite && state.batch && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setUndoing({ target: { batch: state.batch!.id }, title: "Undo Pay all?", detail: `${state.batch!.people} salaries, ${rupees(state.batch!.amount)} in all, become unpaid again.` })}
                >
                  <RotateCcw className="size-4" aria-hidden />
                  Undo Pay all ({state.batch.people})
                </Button>
              )}
            </div>
          )}
          {giving && data.items.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              <PrintButtons
                make={() => [salarySheet(data.items, month, [[type && (type === "teacher" ? "Teachers" : "Staff"), show !== "working" && (show === "left" ? "Left" : "Working and left"), word && `Search: ${word}`].filter(Boolean).join(" · ")].filter(Boolean), todayInIndia())]}
                disabled={res.isFetching}
              />
            </div>
          )}
          {data.items.length === 0 ? (
            <StudentsNotice icon={Users} tone="primary" title="Nobody matches" />
          ) : (
          <Card className="overflow-x-auto">
            <table aria-label="Salary set-up" className="w-full min-w-[44rem] border-collapse text-sm">
              <thead className="border-b border-border bg-background">
                <tr>
                  {["Name", "Post", "Basic", "Gross a month", ...(giving ? [monthTitle(month)] : []), ""].map((h, i) => (
                    <th key={i} scope="col" className={TH}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={`${p.type}:${p.id}`} className="border-t border-surface-muted align-middle first:border-t-0">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <span className="block font-bold">{p.name}</span>
                      <span className="block text-xs text-foreground-muted">{p.type === "teacher" ? "Teacher" : "Staff"}{p.employeeCode ? ` · ${p.employeeCode}` : ""}</span>
                    </th>
                    <td className="px-4 py-3 text-foreground-secondary">{p.post}</td>
                    <td className="whitespace-nowrap px-4 py-3">{p.salary ? rupees(p.salary.basic) : <Badge tone="warning">Not set</Badge>}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold">{p.salary ? rupees(p.salary.gross) : "-"}</td>
                    {giving && (
                      <td className="whitespace-nowrap px-4 py-3">
                        {p.paid ? (
                          <div className="flex items-center gap-2">
                            {p.paid.left > 0 ? (
                              <>
                                <Badge tone="warning">Part paid</Badge>
                                <span className="text-xs text-foreground-muted">
                                  {rupees(p.paid.amount)} paid, {rupees(p.paid.left)} left
                                </span>
                                {mayWrite && p.canPay && (
                                  <Button size="sm" aria-label={`Pay salary of ${p.name}`} onClick={() => setPaying(p)}>
                                    Pay
                                  </Button>
                                )}
                              </>
                            ) : (
                              <>
                                <Badge tone="success">Paid {formatDay(p.paid.on)}</Badge>
                                {p.paid.amount !== p.salary?.gross && <span className="text-xs text-foreground-muted">{rupees(p.paid.amount)}</span>}
                              </>
                            )}
                            {mayWrite && p.paid.canUndo && (
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Undo salary of ${p.name}`}
                                onClick={() => setUndoing({ target: { id: p.paid!.id }, title: `Undo salary of ${p.name}?`, detail: `${rupees(p.paid!.last)} of ${monthTitle(month)} becomes unpaid again.` })}
                              >
                                <RotateCcw className="size-4" aria-hidden />
                                Undo
                              </Button>
                            )}
                          </div>
                        ) : mayWrite && p.canPay ? (
                          <Button size="sm" aria-label={`Pay salary of ${p.name}`} onClick={() => setPaying(p)}>
                            Pay
                          </Button>
                        ) : (
                          <span className="text-foreground-muted">-</span>
                        )}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {mayWrite && (
                        <Button variant="outline" size="sm" aria-label={`${p.salary ? "Change" : "Set"} salary of ${p.name}`} onClick={() => setEditing(p)}>
                          <Pencil className="size-4" aria-hidden />
                          {p.salary ? "Change" : "Set salary"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          )}
        </>
      )}
      {editing && <SalaryDialog person={editing} onClose={() => setEditing(null)} />}
      {paying && state && <GiveSalaryDialog person={paying === "all" ? undefined : paying} month={month} due={state.due} onClose={() => setPaying(null)} />}
      {undoing && <UndoSalaryDialog {...undoing} onClose={() => setUndoing(null)} />}
    </>
  );
}
