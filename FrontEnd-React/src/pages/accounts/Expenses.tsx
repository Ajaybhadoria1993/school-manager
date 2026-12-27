import { useState } from "react";
import { useSearchParams } from "react-router";
import { Ban, Building2, FileDown, Pencil, Plus, ReceiptIndianRupee, Search, Wallet } from "lucide-react";
import { CancelExpenseDialog, ExpenseDialog, VendorDialog } from "../../components/accounts/ExpenseDialogs";
import { DownloadPaper } from "../../components/accounts/DownloadPaper";
import { PaperActions } from "../../components/accounts/PaperActions";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { AppModal } from "../../components/ui/AppModal";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DateRangeControl } from "../../components/ui/DateRangeControl";
import { Input } from "../../components/ui/Input";
import { PageTabs } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { StatCard } from "../../components/ui/StatCard";
import { useToast } from "../../components/ui/toast-context";
import { EXPENSE_MODE_NAMES } from "../../constants/accounts";
import { useCan } from "../../hooks/useCan";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetExpenseOptionsQuery, useGetExpensesQuery, useGetVendorsQuery, useSetVendorActiveMutation } from "../../redux/api/expensesApi";
import type { DateRange, Expense, Vendor } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { monthBounds } from "../../utils/calendar";
import { dashboardPresets } from "../../utils/dashboardRange";
import { rupees } from "../../utils/fees";
import { todayInIndia } from "../../utils/students";

const TH = "whitespace-nowrap px-4 py-3 text-left text-[13.5px] font-semibold text-foreground";
const ALL = "all";

/** What the school spent: the list of the days chosen, what each head came to, and the voucher (a PDF) of each. Vendors are the second tab. */
export default function Expenses() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "vendors" ? "vendors" : "expenses";
  const can = useCan();
  const readOnly = useReadOnlyYear();
  const mayWrite = can("expenses.manage") && !readOnly;

  return (
    <div className="space-y-5">
      <StudentFormHeader title="Expenses" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <PageTabs
        label="Expenses or vendors"
        value={tab}
        onChange={(t) => setParams(t === "vendors" ? { tab: "vendors" } : {}, { replace: true })}
        tabs={[
          { id: "expenses", label: "Expenses" },
          { id: "vendors", label: "Vendors" },
        ]}
      />
      {tab === "vendors" ? <VendorsTab mayWrite={mayWrite} /> : <ExpensesTab mayWrite={mayWrite} />}
    </div>
  );
}

function ExpensesTab({ mayWrite }: { mayWrite: boolean }) {
  const today = todayInIndia();
  const [range, setRange] = useState<DateRange>(monthBounds(today.slice(0, 7)));
  const [head, setHead] = useState("");
  const [show, setShow] = useState<"valid" | "all">("valid");
  const [search, setSearch] = useState("");
  const word = useDebouncedValue(search.trim(), 300);
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  const [cancelling, setCancelling] = useState<Expense | null>(null);
  const [voucher, setVoucher] = useState<Expense | null>(null);
  const options = useGetExpenseOptionsQuery();
  const res = useGetExpensesQuery({ ...range, head, q: word, show, page });
  const data = res.data?.data;

  const reset = () => setPage(1);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {/* The search first, the days and the filters on its right (2026-12-26, the owner). */}
        <div className="relative min-w-56 max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground-muted" aria-hidden />
          <Input
            aria-label="Search expenses"
            placeholder="Details, vendor, bill or number"
            className="pl-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              reset();
            }}
          />
        </div>
        <DateRangeControl
          range={range}
          onChange={(r) => {
            setRange(r);
            reset();
          }}
          noFuture
          presets={dashboardPresets(today)}
        />
        <Select
          aria-label="Spent on"
          className="w-52"
          value={head || ALL}
          onChange={(v) => {
            setHead(v === ALL ? "" : v);
            reset();
          }}
          options={[{ value: ALL, label: "All heads" }, ...(options.data?.data.heads ?? [])]}
        />
        <Select
          aria-label="Which expenses"
          className="w-44"
          value={show}
          onChange={(v) => {
            setShow(v as "valid" | "all");
            reset();
          }}
          options={[
            { value: "valid", label: "Not cancelled" },
            { value: "all", label: "With cancelled" },
          ]}
        />
        {mayWrite && (
          <Button className="ml-auto" onClick={() => setWriting(true)}>
            <Plus className="size-4" aria-hidden />
            Add expense
          </Button>
        )}
      </div>

      {res.isLoading ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : !data ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the expenses."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Spent" value={rupees(data.spent)} icon={Wallet} tone="danger" hint={`${data.count} ${data.count === 1 ? "expense" : "expenses"}`} />
            <StatCard label="Biggest head" value={data.byHead[0]?.head ?? "-"} icon={ReceiptIndianRupee} tone="warning" hint={data.byHead[0] ? rupees(data.byHead[0].amount) : undefined} />
            <StatCard label="Heads used" value={data.byHead.length} icon={Building2} tone="info" />
          </div>

          {data.total === 0 ? (
            <StudentsNotice icon={ReceiptIndianRupee} tone="primary" title={word || head ? "Nothing matches" : "No expense in these days"} actions={mayWrite && !word && !head ? <Button onClick={() => setWriting(true)}>Add expense</Button> : undefined}>
              {!word && !head && <p>Write down each bill the school pays, so the day book and the reports add up.</p>}
            </StudentsNotice>
          ) : (
            <Card className="relative overflow-x-auto">
              <table aria-label="Expenses" className="w-full min-w-[56rem] border-collapse text-sm">
                <thead className="border-b border-border bg-background">
                  <tr>
                    {["Number", "Date", "Spent on", "Details", "Paid by", "Amount", ""].map((h, i) => (
                      <th key={i} scope="col" className={TH}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((e) => (
                    <tr key={e.id} className="border-t border-surface-muted align-middle first:border-t-0">
                      <td className="whitespace-nowrap px-4 py-3 text-foreground-secondary">{e.number}</td>
                      <td className="whitespace-nowrap px-4 py-3">{formatDay(e.date)}</td>
                      <td className="px-4 py-3">{e.head}</td>
                      <td className="px-4 py-3">
                        <span className={e.status === "cancelled" ? "block font-medium line-through" : "block font-medium"}>{e.title}</span>
                        <span className="block text-xs text-foreground-muted">{[e.vendorName, e.billNumber ? `Bill ${e.billNumber}` : ""].filter(Boolean).join(" · ")}</span>
                        {e.cancelled && <span className="block text-xs text-danger">Cancelled: {e.cancelled.reason}</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-foreground-secondary">
                        {EXPENSE_MODE_NAMES[e.mode]}
                        {e.reference ? ` ${e.reference}` : ""}
                      </td>
                      <td className={e.status === "cancelled" ? "whitespace-nowrap px-4 py-3 text-right text-foreground-muted line-through" : "whitespace-nowrap px-4 py-3 text-right font-semibold"}>{rupees(e.amount)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <Button variant="outline" size="sm" aria-label={`Voucher ${e.number}`} onClick={() => setVoucher(e)}>
                          <FileDown className="size-4" aria-hidden />
                          Voucher
                        </Button>
                        <DownloadPaper kind="expense-voucher" id={e.id} number={e.number} />
                        {mayWrite && e.status === "valid" && (
                          <Button variant="ghost" size="sm" aria-label={`Cancel ${e.number}`} onClick={() => setCancelling(e)}>
                            <Ban className="size-4" aria-hidden />
                          </Button>
                        )}
                        {e.status === "cancelled" && <Badge tone="danger">Cancelled</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {(page > 1 || data.hasMore) && (
            <div className="flex items-center justify-between">
              <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <span className="text-sm text-foreground-muted">Page {page}</span>
              <Button variant="outline" size="sm" disabled={!data.hasMore} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}

      {writing && <ExpenseDialog onClose={() => setWriting(false)} onSaved={setVoucher} />}
      {cancelling && <CancelExpenseDialog expense={cancelling} onClose={() => setCancelling(null)} />}
      {voucher && <VoucherWindow expense={voucher} onClose={() => setVoucher(null)} />}
    </>
  );
}

/** The voucher of one expense: what it was and the ways to save or send the PDF. */
function VoucherWindow({ expense, onClose }: { expense: Expense; onClose: () => void }) {
  return (
    <AppModal title={`Voucher ${expense.number}`} icon={FileDown} onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <p className="text-sm text-foreground-muted">
        {expense.title} · {rupees(expense.amount)} · {formatDay(expense.date)}
      </p>
      <div className="flex flex-wrap gap-2">
        <PaperActions kind="expense-voucher" id={expense.id} fileName={`Voucher-${expense.number.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`} />
      </div>
    </AppModal>
  );
}

function VendorsTab({ mayWrite }: { mayWrite: boolean }) {
  const [show, setShow] = useState<"active" | "inactive">("active");
  const [editing, setEditing] = useState<Vendor | "new" | null>(null);
  const res = useGetVendorsQuery(show);
  const [setActive] = useSetVendorActiveMutation();
  const { push } = useToast();
  const items = res.data?.data.items ?? [];

  async function toggle(v: Vendor) {
    try {
      await setActive({ id: v.id, active: !v.active }).unwrap();
      push("success", v.active ? `${v.name} is not in use now` : `${v.name} is in use again`);
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not do this.");
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Select
          aria-label="Which vendors"
          className="w-44"
          value={show}
          onChange={(v) => setShow(v as "active" | "inactive")}
          options={[
            { value: "active", label: "In use" },
            { value: "inactive", label: "Not in use" },
          ]}
        />
        {mayWrite && (
          <Button className="ml-auto" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden />
            Add vendor
          </Button>
        )}
      </div>
      {res.isLoading ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : items.length === 0 ? (
        <StudentsNotice icon={Building2} tone="primary" title={show === "active" ? "No vendor yet" : "No vendor is out of use"} actions={mayWrite && show === "active" ? <Button onClick={() => setEditing("new")}>Add vendor</Button> : undefined}>
          {show === "active" && <p>A vendor is a shop or a person the school pays. Add them once and choose them when an expense is written.</p>}
        </StudentsNotice>
      ) : (
        <Card className="overflow-x-auto">
          <table aria-label="Vendors" className="w-full min-w-[44rem] border-collapse text-sm">
            <thead className="border-b border-border bg-background">
              <tr>
                {["Name", "Mobile", "GST number", "Bills", "Paid so far", ""].map((h, i) => (
                  <th key={i} scope="col" className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((v) => (
                <tr key={v.id} className="border-t border-surface-muted align-middle first:border-t-0">
                  <th scope="row" className="px-4 py-3 text-left font-normal">
                    <span className="block font-bold">{v.name}</span>
                    {v.address && <span className="block text-xs text-foreground-muted">{v.address}</span>}
                  </th>
                  <td className="px-4 py-3">{v.mobile ?? "-"}</td>
                  <td className="px-4 py-3">{v.gstin ?? "-"}</td>
                  <td className="px-4 py-3">{v.bills ?? 0}</td>
                  <td className="px-4 py-3 font-semibold">{rupees(v.paid ?? 0)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {mayWrite && (
                      <>
                        <Button variant="outline" size="sm" aria-label={`Change ${v.name}`} onClick={() => setEditing(v)}>
                          <Pencil className="size-4" aria-hidden />
                          Change
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => void toggle(v)}>
                          {v.active ? "Stop using" : "Use again"}
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {editing && <VendorDialog vendor={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
