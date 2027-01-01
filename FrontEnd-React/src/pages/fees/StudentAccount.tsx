import { RemindButton } from "../../components/fees/RemindButton";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { AlarmClock, BadgePercent, Bus, CalendarRange, CircleCheck, FileDown, IndianRupee, ListChecks, ListPlus, Printer, ReceiptText, RotateCcw, Undo2, UserRound, Wallet } from "lucide-react";
import { ConfirmModal } from "../../components/classes/ConfirmModal";
import { DocumentDialog } from "../../components/documents/DocumentDialog";
import { BounceDialog, CancelDialog, ClearDialog, DiscountDialog, WaiveDialog, OptionalDialog, OwnFeesDialog, PaymentDialog, RefundDialog, SettleDialog } from "../../components/fees/AccountDialogs";
import { StudentPlanDialog } from "../../components/fees/StudentPlanDialog";
import { ReviewNotice } from "../../components/fees/special/ReviewNotice";
import { BusFeeDialog } from "../../components/fees/BusFeeDialog";
import { DownloadPaper } from "../../components/accounts/DownloadPaper";
import { AppModal } from "../../components/ui/AppModal";
import { PaperActions } from "../../components/accounts/PaperActions";
import { BillSheet, ReceiptSheet, TotalReceiptSheet } from "../../components/fees/FeeSheets";
import { LineStatusBadge } from "../../components/fees/LineStatusBadge";
import { SummaryCard } from "../../components/fees/FeeSummary";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageBackNav } from "../../components/ui/PageBackNav";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { modeLabel, waitingIn } from "../../constants/fees";
import { useCan } from "../../hooks/useCan";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetFeeAccountQuery, useResetOwnFeesMutation, useSetStudentTypeMutation } from "../../redux/api/feesApi";
import type { AccountView, FeeAccount, FeePayment, FeeRefund, StudentType } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { concessionText, isAnytime, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { StudentTags } from "../../components/students/StudentTags";

const TH = "whitespace-nowrap px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-foreground-muted";
const NUM = "whitespace-nowrap px-4 py-2.5 text-right tabular-nums";

/** On a phone each row of these tables is a block of its own (nothing to slide sideways): the headings go, and a cell says its own name (`data-label`). */
const PHONE_HEAD = "max-sm:hidden";
const PHONE_ROW = "max-sm:grid max-sm:grid-cols-6 max-sm:gap-x-3 max-sm:gap-y-2 max-sm:px-4 max-sm:py-3.5";
const PHONE_CELL = "max-sm:p-0";
const PHONE_LABEL = "max-sm:p-0 max-sm:text-left max-sm:before:mb-0.5 max-sm:before:block max-sm:before:text-xs max-sm:before:font-medium max-sm:before:text-foreground-muted max-sm:before:no-underline max-sm:before:content-[attr(data-label)]";

type Dialog =
  | { kind: "sibling" | "staffWard" }
  | { kind: "pay" | "discount" | "own" | "plan" | "optional" | "settle" | "refund" | "reset" | "bill" | "total" | "bus" }
  | { kind: "payFor"; amount: number }
  | { kind: "receipt"; id: string }
  | { kind: "voucher"; id: string }
  | { kind: "cancel"; payment?: FeePayment; refund?: FeeRefund }
  | { kind: "clear" | "bounce"; payment: FeePayment }
  | { kind: "waive"; fine: FeeAccount["lines"][number] };

/** A part of the account: its heading with its own buttons, then what it holds. */
function Part({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h2 className="text-[15px] font-bold">{title}</h2>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {children}
      </Card>
    </section>
  );
}

/**
 * Every fee of the year with its date, what is paid and what is still to pay. Every fee still owed has its own Collect fee at the right
 * (2026-12-07, owner), an upcoming one too (a family may pay before the day). It starts with what pays everything owed up to it: a payment
 * fills the admission fees and the oldest fee first, so an instalment left from before and the next one are paid together.
 */
function FeesTable({ account, collect, waive }: { account: FeeAccount; collect?: (amount: number) => void; waive?: (fine: FeeAccount["lines"][number]) => void }) {
  const actions = !!collect || !!waive;
  const discount = account.totals.discount > 0;
  const upTo = new Map<string, number>();
  let owedNow = 0;
  // Every fee still owed, the upcoming ones too: a family may pay before the day (2026-12-07, owner).
  for (const l of account.lines.filter((x) => x.due > 0)) {
    owedNow += Math.round(l.due * 100);
    upTo.set(l.id, owedNow / 100);
  }
  // Amount, Paid and Due side by side on a phone; with a Discount too, two and two.
  const money = cn(NUM, PHONE_LABEL, discount ? "max-sm:col-span-3" : "max-sm:col-span-2");
  if (account.lines.length === 0) return <p className="border-t border-border px-4 py-5 text-sm text-foreground-muted">{account.custom ? "This student pays no fees." : "No fees yet. Set the class fees in Fee structure."}</p>;
  return (
    <div className="relative overflow-x-auto">
      <table aria-label="Fees" className="w-full border-collapse max-sm:block sm:min-w-[40rem] text-sm">
        <thead className={PHONE_HEAD}>
          <tr className="border-y border-border bg-background">
            <th scope="col" className={TH}>Fee</th>
            <th scope="col" className={TH}>Due date</th>
            <th scope="col" className={cn(TH, "text-right")}>Amount</th>
            {discount && <th scope="col" className={cn(TH, "text-right")}>Concession</th>}
            <th scope="col" className={cn(TH, "text-right")}>Paid</th>
            <th scope="col" className={cn(TH, "text-right")}>Due</th>
            <th scope="col" className={TH}>Status</th>
            {actions && <th scope="col" className="w-36"><span className="sr-only">Collect</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-muted max-sm:block max-sm:border-t max-sm:border-border max-sm:divide-border">
          {account.lines.map((l) => (
            <tr key={l.id} className={cn(PHONE_ROW, l.status === "late" && l.due > 0 && "bg-danger-soft/40", l.status === "due" && l.due > 0 && "bg-warning-soft/50", (l.status === "paid" || l.status === "moved") && "text-foreground-muted")}>
              <th scope="row" className={cn("px-4 py-2.5 text-left font-semibold max-sm:col-span-4", PHONE_CELL)}>
                {l.name}
                {l.addedBy && <span className="block text-xs font-normal text-foreground-muted">{`Added by ${l.addedBy}`}</span>}
              </th>
              <td className={cn("whitespace-nowrap px-4 py-2.5 text-foreground-muted max-sm:order-1 max-sm:col-span-6 max-sm:-mt-1.5 max-sm:text-xs", PHONE_CELL)}>
                {isAnytime(l, account.year) ? (
                  `Any time till ${formatDay(l.dueDate)}`
                ) : (
                  <>
                    <span className="sm:hidden">Due date </span>
                    {formatDay(l.dueDate)}
                  </>
                )}
              </td>
              <td data-label="Amount" className={cn(money, "max-sm:order-2")}>{rupees(l.amount)}</td>
              {discount && <td data-label="Concession" className={cn(money, "max-sm:order-2")}>{l.discount + l.off > 0 ? rupees(l.discount + l.off) : "-"}</td>}
              <td data-label="Paid" className={cn(money, "max-sm:order-2", l.paid > 0 && "text-success")}>
                {l.paid > 0 ? rupees(l.paid) : "-"}
                {(l.fromAdvance ?? 0) > 0 && <span className="block text-xs font-normal text-foreground-muted">{`${rupees(l.fromAdvance ?? 0)} from advance`}</span>}
              </td>
              <td data-label="Due" className={cn(money, "font-bold max-sm:order-2")}>{l.due > 0 ? rupees(l.due) : "-"}</td>
              <td className={cn("px-4 py-2.5 max-sm:col-span-2 max-sm:text-right", PHONE_CELL)}>
                <span className="inline-flex flex-wrap gap-1.5 max-sm:justify-end">
                  <LineStatusBadge status={l.status} />
                  {l.paid > 0 && l.due > 0 && <Badge tone="info">Part paid</Badge>}
                </span>
              </td>
              {actions && (
                <td className={cn("whitespace-nowrap px-3 py-1.5 text-right max-sm:order-3 max-sm:col-span-6 max-sm:flex max-sm:gap-2 max-sm:empty:hidden max-sm:[&>button]:flex-1", PHONE_CELL)}>
                  {waive && l.kind === "fine" && l.due > 0 && (
                    <Button size="sm" variant="ghost" aria-label={`Let go: ${l.name}`} onClick={() => waive(l)}>
                      Let go
                    </Button>
                  )}
                  {collect && upTo.has(l.id) && (
                    <Button size="sm" variant="accent" aria-label={`Collect fee for ${l.name}`} onClick={() => collect(upTo.get(l.id)!)}>
                      <IndianRupee className="size-4" aria-hidden />
                      Collect fee
                    </Button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot className="max-sm:block">
          <tr className={cn("border-t border-border bg-primary-soft/50 font-bold", PHONE_ROW)}>
            <th scope="row" colSpan={2} className={cn("px-4 py-2.5 text-left max-sm:col-span-6", PHONE_CELL)}>Total</th>
            <td data-label="Amount" className={money}>{rupees(account.totals.total + account.totals.discount)}</td>
            {discount && <td data-label="Concession" className={money}>{rupees(account.totals.discount)}</td>}
            <td data-label="Paid" className={money}>{rupees(account.totals.paid)}</td>
            <td data-label="Due" className={money}>{rupees(account.totals.due)}</td>
            <td className="max-sm:hidden" />
            {collect && <td className="max-sm:hidden" />}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Under Paid: the advance kept, and money given back. */
const paidHint = (t: FeeAccount["totals"]) =>
  [t.advance > 0 ? `${rupees(t.advance)} advance` : "", t.refunded > 0 ? `${rupees(t.refunded)} given back` : ""].filter(Boolean).join(", ");

/** The receipts of the year (a cancelled one stays, crossed out, with why). */
function Receipts({ account, mayManage, sends, open }: { account: FeeAccount; mayManage: boolean; sends: boolean; open: (d: Dialog) => void }) {
  if (account.payments.length === 0) return <p className="border-t border-border px-4 py-5 text-sm text-foreground-muted">Nothing paid yet</p>;
  return (
    <div className="relative overflow-x-auto">
      <table aria-label="Receipts" className="w-full border-collapse max-sm:block sm:min-w-[40rem] text-sm">
        <thead className={PHONE_HEAD}>
          <tr className="border-y border-border bg-background">
            <th scope="col" className={TH}>Receipt no.</th>
            <th scope="col" className={TH}>Date</th>
            <th scope="col" className={TH}>Paid by</th>
            <th scope="col" className={cn(TH, "text-right")}>Amount</th>
            <th scope="col" className={TH}>Received by</th>
            <th scope="col" className="w-44"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-muted max-sm:block max-sm:border-t max-sm:border-border max-sm:divide-border">
          {account.payments.map((p) => (
            <tr key={p.id} className={PHONE_ROW}>
              <th scope="row" className={cn("px-4 py-2.5 text-left font-semibold max-sm:col-span-4", PHONE_CELL)}>
                {p.number}
                {p.status === "pending" && (
                  <span className="block text-xs font-normal">
                    <Badge tone="warning">Not cleared</Badge>
                  </span>
                )}
                {p.cancelled && (
                  <span className="block text-xs font-normal text-danger">
                    <Badge tone="danger" className="mr-1.5">{p.status === "bounced" ? "Bounced" : "Cancelled"}</Badge>
                    {p.cancelled.reason}
                  </span>
                )}
                {p.clearance?.status === "cleared" && p.clearance.on && <span className="block text-xs font-normal text-foreground-muted">{`Cleared on ${formatDay(p.clearance.on)}`}</span>}
              </th>
              <td data-label="Date" className={cn("whitespace-nowrap px-4 py-2.5 text-foreground-muted max-sm:order-1 max-sm:col-span-2", PHONE_LABEL)}>{formatDay(p.paidOn)}</td>
              <td data-label="Paid by" className={cn("px-4 py-2.5 max-sm:order-1 max-sm:col-span-2", PHONE_LABEL)}>
                {modeLabel(p.mode)}
                {p.reference && <span className="block text-xs text-foreground-muted">{p.reference}</span>}
              </td>
              <td className={cn(NUM, "font-bold max-sm:col-span-2", PHONE_CELL, (p.cancelled || p.status === "pending") && "text-foreground-muted", p.cancelled && "line-through")}>
                {rupees(p.amount)}
                {p.advance > 0 && <span className="block text-xs font-normal text-foreground-muted">{`${rupees(p.advance)} advance`}</span>}
              </td>
              <td data-label="Received by" className={cn("px-4 py-2.5 text-foreground-muted max-sm:order-1 max-sm:col-span-2 max-sm:min-w-0 max-sm:break-words", PHONE_LABEL)}>{p.receivedBy}</td>
              <td className={cn("px-3 py-1.5 text-right max-sm:order-2 max-sm:col-span-6 max-sm:text-left", PHONE_CELL)}>
                <span className="inline-flex gap-1.5 max-sm:flex-wrap">
                  <Button variant="outline" size="sm" aria-label={`Receipt ${p.number}`} onClick={() => open({ kind: "receipt", id: p.id })}>
                    <ReceiptText className="size-4" aria-hidden />
                    Receipt
                  </Button>
                  {sends && <DownloadPaper kind="fee-receipt" id={p.id} number={p.number} />}
                  {mayManage && p.status === "pending" && (
                    <>
                      <Button variant="outline" size="sm" aria-label={`Cleared: receipt ${p.number}`} onClick={() => open({ kind: "clear", payment: p })}>
                        Cleared
                      </Button>
                      <Button variant="ghost" size="sm" aria-label={`Bounced: receipt ${p.number}`} onClick={() => open({ kind: "bounce", payment: p })}>
                        Bounced
                      </Button>
                    </>
                  )}
                  {mayManage && p.status === "valid" && p.source !== "carried" && (
                    <Button variant="ghost" size="sm" aria-label={`Cancel receipt ${p.number}`} onClick={() => open({ kind: "cancel", payment: p })}>
                      Cancel
                    </Button>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Refunds({ account, mayManage, sends, open }: { account: FeeAccount; mayManage: boolean; sends: boolean; open: (d: Dialog) => void }) {
  return (
    <div className="relative overflow-x-auto">
      <table aria-label="Money given back" className="w-full border-collapse max-sm:block sm:min-w-[36rem] text-sm">
        <thead className={PHONE_HEAD}>
          <tr className="border-y border-border bg-background">
            <th scope="col" className={TH}>Date</th>
            <th scope="col" className={TH}>What</th>
            <th scope="col" className={TH}>Paid by</th>
            <th scope="col" className={cn(TH, "text-right")}>Amount</th>
            <th scope="col" className="w-28"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-muted max-sm:block max-sm:border-t max-sm:border-border max-sm:divide-border">
          {account.refunds.map((r) => (
            <tr key={r.id} className={PHONE_ROW}>
              <td data-label="Date" className={cn("whitespace-nowrap px-4 py-2.5 text-foreground-muted max-sm:order-1 max-sm:col-span-3", PHONE_LABEL)}>{formatDay(r.paidOn)}</td>
              <th scope="row" className={cn("px-4 py-2.5 text-left font-semibold max-sm:col-span-4", PHONE_CELL)}>
                {r.note}
                {r.cancelled && <span className="block text-xs font-normal text-danger">{`Cancelled: ${r.cancelled.reason}`}</span>}
              </th>
              <td data-label="Paid by" className={cn("px-4 py-2.5 max-sm:order-1 max-sm:col-span-3", PHONE_LABEL)}>{modeLabel(r.mode)}</td>
              <td className={cn(NUM, "font-bold max-sm:col-span-2", PHONE_CELL, r.cancelled && "text-foreground-muted line-through")}>{rupees(r.amount)}</td>
              <td className={cn("whitespace-nowrap px-3 py-1.5 text-right max-sm:order-2 max-sm:col-span-6 max-sm:text-left", PHONE_CELL)}>
                <span className="inline-flex gap-1.5 max-sm:flex-wrap">
                  {/* An advance moved into a later year left nobody's hands: no voucher. */}
                  {sends && !r.moved && <DownloadPaper kind="refund-voucher" id={r.id} number={r.number} />}
                  {mayManage && !r.cancelled && !r.moved && (
                    <Button variant="ghost" size="sm" aria-label={`Cancel the return of ${rupees(r.amount)}`} onClick={() => open({ kind: "cancel", refund: r })}>
                      Cancel
                    </Button>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One student's fees (`/fees/students/:studentId?year=`): what they owe and have paid, every fee with its date, the receipts, and what the
 * school may change (a payment, a discount, the student's own fees, new or old, a cancelled receipt; for a student who left, the final fee and
 * money given back). An earlier year only takes payments.
 */
export default function StudentAccountPage() {
  const { studentId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const yearId = params.get("year") ?? undefined;
  const view: AccountView = useMemo(() => ({ studentId, ...(yearId ? { yearId } : {}) }), [studentId, yearId]);
  const can = useCan();
  const readOnly = useReadOnlyYear();
  const res = useGetFeeAccountQuery(view);
  const [setType, typing] = useSetStudentTypeMutation();
  const [reset] = useResetOwnFeesMutation();
  const { push } = useToast();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  // The answer of the student and year on screen only: never one left over from another.
  const account = res.currentData?.data;
  // Collect fee on Student fees (2026-12-07) opens a student with ?pay=1: the payment window opens at once, and the address forgets it (a
  // reload does not open it again).
  const wantsPay = params.get("pay") === "1";
  useEffect(() => {
    if (!wantsPay || !account) return;
    const next = new URLSearchParams(params);
    next.delete("pay");
    setParams(next, { replace: true });
    if (can("fees.collect") && !readOnly && account.totals.due > 0) setDialog({ kind: "pay" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsPay, account]);
  // Change fees beside an RTE / BPL student on Fee structure (2027-01-01) opens the student the same way, with ?change=1.
  const wantsChange = params.get("change") === "1";
  useEffect(() => {
    if (!wantsChange || !account) return;
    const next = new URLSearchParams(params);
    next.delete("change");
    setParams(next, { replace: true });
    if (can("fees.manage") && !readOnly && account.year?.status === "active") setDialog({ kind: "own" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsChange, account]);

  if (!account) {
    return (
      <div className="space-y-5">
        <header>
          <h1 className="text-page-heading">Student fees</h1>
          <PageBackNav className="mt-2" crumbs={[{ label: "Student fees", to: "/fees/students" }, { label: "Student" }]} />
        </header>
        {res.error ? (
          <Card className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the fees."}</p>
            <Button variant="outline" onClick={() => void res.refetch()}>
              Try again
            </Button>
          </Card>
        ) : (
          <Skeleton className="h-72 rounded-2xl" />
        )}
      </div>
    );
  }

  const { student, totals, year } = account;
  const left = student.status === "inactive";
  const running = year.status === "active";
  const mayCollect = can("fees.collect") && !readOnly;
  // Whoever may only look (fees.view: the vice principal, the director) sees the fees and the papers, and sends nothing; the list of all students is not theirs.
  const sends = can("fees.collect", "fees.manage");
  const crumbs = sends ? [{ label: "Student fees", to: "/fees/students" }, { label: student.name }] : [{ label: "Students", to: "/school/students" }, { label: student.name }];
  // Back to the class fees: asked from inside Change fees and How it is paid, only for a student with fees or payment days of their own (2026-12-07, owner).
  const useClassFees = account.custom || account.ownDays ? () => setDialog({ kind: "reset" }) : undefined;
  const mayManage = can("fees.manage") && !readOnly;
  const mayEdit = mayManage && running;
  const parent = student.guardians[0];
  const remindTo = student.guardians.find((g) => g.mobile)?.mobile;
  const receipt = dialog?.kind === "receipt" ? account.payments.find((p) => p.id === dialog.id) : undefined;
  const given = dialog?.kind === "voucher" ? account.refunds.find((r) => r.id === dialog.id) : undefined;

  async function changeType(type: StudentType) {
    try {
      await setType({ studentIds: [student.id], type }).unwrap();
      push("success", type === "new" ? "Marked as a new student" : "Marked as an old student");
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <UserRound className="size-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-page-heading flex flex-wrap items-center gap-2">
              {student.name}<StudentTags id={student.id} />
              {left && <Badge tone="danger">Left</Badge>}
            </h1>
            <p className="text-sm text-foreground-muted">
              {[student.classLabel, student.admissionNumber, parent ? `${parent.name}${parent.mobile ? ` (${parent.mobile})` : ""}` : null].filter(Boolean).join(" · ")}
            </p>
            <PageBackNav className="mt-2" crumbs={crumbs} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* 2026-12-22 (owner): the top Collect fee is gone (each fee still owed has its own); here is one receipt for everything paid. */}
          {account.payments.some((p) => p.status === "valid") && (
            <Button variant="accent" onClick={() => setDialog({ kind: "total" })}>
              <ReceiptText className="size-4" aria-hidden />
              Total receipt
            </Button>
          )}
          {mayCollect && totals.due === 0 && (
            <Button variant="outline" onClick={() => setDialog({ kind: "pay" })}>
              <IndianRupee className="size-4" aria-hidden />
              Take advance
            </Button>
          )}
          <Button variant="outline" onClick={() => setDialog({ kind: "bill" })}>
            <Printer className="size-4" aria-hidden />
            Fee bill
          </Button>
          {sends && !readOnly && totals.dueNow > 0 && remindTo && (
            <RemindButton studentId={student.id} name={student.name} mobile={remindTo} />
          )}
        </div>
      </header>

      {account.years.length > 1 && (
        <div role="group" aria-label="Year" className="flex flex-wrap gap-2">
          {account.years.map((y) => (
            <button
              key={y.id}
              type="button"
              aria-pressed={y.id === year.id}
              onClick={() => setParams({ year: y.id }, { replace: true })}
              className={cn(
                "h-9 cursor-pointer rounded-xl border px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
                y.id === year.id ? "border-transparent bg-primary-soft text-primary-deep ring-2 ring-inset ring-primary/30" : "border-border bg-surface hover:border-primary/50"
              )}
            >
              {y.name}
              {y.due > 0 && <span className="ml-2 text-danger tabular-nums">{rupees(y.due)} due</span>}
            </button>
          ))}
        </div>
      )}
      {/* 2026-12-22 (owner): the fee an earlier year left unpaid is said as that year's fee, on this year's account. The years come newest first. */}
      {account.years
        .slice(account.years.findIndex((y) => y.id === year.id) + 1)
        .filter((y) => y.due > 0)
        .map((y) => (
          <p key={y.id} className="text-sm font-semibold text-danger">{`Earlier year's fee still to pay: ${rupees(y.due)} of ${y.name}`}</p>
        ))}
      {/* 2026-12-27 (owner): what this session left unpaid went into the next one; the record says so. */}
      {(account.moves ?? []).map((m) => (
        <p key={m.at} className="text-sm font-semibold text-info">{`Not paid in ${year.name}, moved to ${m.to}: ${rupees(m.amount)}`}</p>
      ))}

      <section aria-label="Summary" className={cn("grid gap-4 sm:grid-cols-2", totals.dueNow > 0 ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
        <SummaryCard icon={Wallet} tone="blue" label="Total fee" value={rupees(totals.total)} hint={totals.discount > 0 ? `${rupees(totals.discount)} concession` : undefined} />
        <SummaryCard icon={CircleCheck} tone="green" label="Paid" value={rupees(totals.paid)} hint={paidHint(totals) || undefined} />
        <SummaryCard
          icon={IndianRupee}
          tone="orange"
          label="Still to pay"
          value={rupees(totals.due)}
          hint={totals.pending > 0 ? `${rupees(totals.pending)} by ${waitingIn(account.payments)}, not cleared` : totals.due > totals.dueNow ? `${rupees(totals.due - totals.dueNow)} later in the year` : undefined}
        />
        {/* 2026-12-22 (owner): a To pay now of ₹0 says nothing, so the card is only there when something is to be paid now. */}
        {totals.dueNow > 0 && <SummaryCard icon={AlarmClock} tone="purple" label="To pay now" value={rupees(totals.dueNow)} hint={totals.late > 0 ? `${rupees(totals.late)} of it late` : undefined} />}
      </section>

      {!running && <p className="rounded-xl bg-surface-muted px-4 py-2.5 text-sm font-medium">{`${year.name} is over: payments can still be added to it.`}</p>}

      {(left || account.settlement) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warning-soft px-4 py-3 text-sm font-medium">
          <span>
            {account.settlement
              ? `Final fees ${rupees(account.settlement.total)}, set by ${account.settlement.by}: ${account.settlement.note}`
              : "This student has left. Set what the school takes."}
          </span>
          {mayManage && (
            <span className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "settle" })}>
                {account.settlement ? "Change final fees" : "Set final fees"}
              </Button>
              {totals.received - totals.refunded > 0 && (
                <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "refund" })}>
                  <Undo2 className="size-4" aria-hidden />
                  Give money back
                </Button>
              )}
            </span>
          )}
        </div>
      )}

      {!left && <ReviewNotice account={account} />}

      {(account.siblings ?? []).length > 0 && (
        <div aria-label="Siblings" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary-soft px-4 py-2.5 text-sm font-semibold text-primary-deep">
          <span>
            {"Sibling in this school: "}
            {account.siblings!.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ", "}
                <Link to={`/fees/students/${s.id}`} className="underline underline-offset-2">
                  {s.name}
                </Link><StudentTags id={s.id} />
                {s.classLabel && ` (${s.classLabel})`}
              </span>
            ))}
          </span>
          {mayEdit && !account.discount && account.lines.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "sibling" })}>
              <BadgePercent className="size-4" aria-hidden />
              Sibling concession
            </Button>
          )}
        </div>
      )}

      {account.staffWard && (
        <div aria-label="School staff family" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary-soft px-4 py-2.5 text-sm font-semibold text-primary-deep">
          <span>{`${account.staffWard.relation === "child" ? "Child" : "Relative"} of ${account.staffWard.name} (${account.staffWard.kind === "teacher" ? "teacher" : "staff"})`}</span>
          {mayEdit && !account.discount && account.lines.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "staffWard" })}>
              <BadgePercent className="size-4" aria-hidden />
              Staff concession
            </Button>
          )}
        </div>
      )}

      {account.discount && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-success-soft px-4 py-2.5 text-sm font-semibold text-success">
          <span>{`Concession ${concessionText(account.discount)} = ${rupees(account.discount.amount)} · ${account.discount.reason} · ${account.discount.by}${account.discount.from ? ` · from ${account.discount.from}` : ""}`}</span>
          {mayEdit && (
            <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "discount" })}>
              Change concession
            </Button>
          )}
        </div>
      )}

      <Part
        title="Fees"
        actions={
          mayEdit ? (
            <>
              <div className="w-36">
                <Select
                  aria-label="New or old student"
                  value={account.type}
                  disabled={typing.isLoading}
                  options={[
                    { value: "new", label: "New student" },
                    { value: "old", label: "Old student" },
                  ]}
                  onChange={(v) => v !== account.type && void changeType(v as StudentType)}
                />
              </div>
              {account.optional.length > 0 && !account.custom && (
                <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "optional" })}>
                  <ListChecks className="size-4" aria-hidden />
                  Optional fees
                </Button>
              )}
              {!account.discount && account.lines.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "discount" })}>
                  <BadgePercent className="size-4" aria-hidden />
                  Concession
                </Button>
              )}
              {account.lines.some((l) => l.kind === "yearly" && l.due > 0) && (
                <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "plan" })}>
                  <CalendarRange className="size-4" aria-hidden />
                  How it is paid
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "bus" })}>
                <Bus className="size-4" aria-hidden />
                {account.bus ? "Bus fee: on" : "Bus fee"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setDialog({ kind: "own" })}>
                <ListPlus className="size-4" aria-hidden />
                {account.lines.some((l) => l.kind !== "fine" && l.kind !== "bus" && l.kind !== "previous") ? "Change fees" : "Add fees"}
              </Button>
            </>
          ) : (
            <Badge tone="neutral">{account.type === "new" ? "New student" : "Old student"}</Badge>
          )
        }
      >
        {account.custom && !account.settlement && <p className="border-t border-border px-4 py-2 text-xs font-semibold text-primary-deep">This student has their own fees. A change of the class fees does not touch them.</p>}
        {account.ownDays && !account.custom && !account.settlement && <p className="border-t border-border px-4 py-2 text-xs font-semibold text-primary-deep">This family pays the class fees on their own days. If the class fees change, their instalments change too.</p>}
        <FeesTable account={account} collect={mayCollect ? (amount) => setDialog({ kind: "payFor", amount }) : undefined} waive={mayEdit ? (fine) => setDialog({ kind: "waive", fine }) : undefined} />
      </Part>

      <Part title="Receipts">
        <Receipts account={account} mayManage={mayManage} sends={sends} open={setDialog} />
      </Part>

      {account.refunds.length > 0 && (
        <Part title="Money given back">
          <Refunds account={account} mayManage={mayManage} sends={sends} open={setDialog} />
        </Part>
      )}

      {(dialog?.kind === "pay" || dialog?.kind === "payFor") && (
        <PaymentDialog account={account} view={view} startAmount={dialog.kind === "payFor" ? dialog.amount : undefined} onClose={close} onSaved={(id) => setDialog({ kind: "receipt", id })} />
      )}
      {dialog?.kind === "discount" && <DiscountDialog account={account} view={view} onClose={close} />}
      {dialog?.kind === "sibling" && <DiscountDialog account={account} view={view} onClose={close} reason="Sibling" />}
      {dialog?.kind === "staffWard" && <DiscountDialog account={account} view={view} onClose={close} reason={account.staffWard?.relation === "relative" ? "Staff relative" : "Staff child"} />}
      {dialog?.kind === "own" && <OwnFeesDialog account={account} view={view} onClose={close} onUseClassFees={useClassFees} />}
      {dialog?.kind === "bus" && <BusFeeDialog account={account} view={view} onClose={close} />}
      {dialog?.kind === "plan" && <StudentPlanDialog account={account} view={view} onClose={close} onUseClassFees={useClassFees} />}
      {dialog?.kind === "optional" && <OptionalDialog account={account} view={view} onClose={close} />}
      {dialog?.kind === "settle" && <SettleDialog account={account} view={view} onClose={close} />}
      {dialog?.kind === "refund" && <RefundDialog account={account} view={view} onClose={close} onSaved={(id) => setDialog({ kind: "voucher", id })} />}
      {dialog?.kind === "voucher" && given && (
        <AppModal title={`Voucher ${given.number}`} icon={FileDown} onClose={close} footer={<Button onClick={close}>Done</Button>}>
          <p className="text-sm text-foreground-muted">
            {given.note} · {rupees(given.amount)} · {formatDay(given.paidOn)}
          </p>
          <div className="flex flex-wrap gap-2">
            <PaperActions
              kind="refund-voucher"
              id={given.id}
              fileName={`Refund-${given.number.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`}
              mobile={account.student.guardians.find((g) => g.mobile)?.mobile}
            />
          </div>
        </AppModal>
      )}
      {dialog?.kind === "cancel" && <CancelDialog view={view} payment={dialog.payment} refund={dialog.refund} onClose={close} />}
      {dialog?.kind === "clear" && <ClearDialog view={view} payment={dialog.payment} onClose={close} />}
      {dialog?.kind === "waive" && <WaiveDialog view={view} fine={dialog.fine} onClose={close} />}
      {dialog?.kind === "bounce" && <BounceDialog view={view} payment={dialog.payment} onClose={close} />}
      {dialog?.kind === "reset" && (
        <ConfirmModal
          title={`Use the class fees for ${student.name}?`}
          confirmLabel="Use class fees"
          tone="primary"
          icon={RotateCcw}
          onClose={close}
          onConfirm={async () => {
            await reset({ view }).unwrap();
            push("success", "Class fees brought back");
          }}
        >
          <p>
            {account.custom ? "Their own fees go." : "They'll pay on the class's days again."} What is paid stays{account.discount && ", and so does their concession"}.
          </p>
        </ConfirmModal>
      )}
      {dialog?.kind === "receipt" && receipt && (
        <DocumentDialog
          title={`Receipt ${receipt.number}`}
          compact
          onClose={close}
          actions={
            sends && (
            <PaperActions
              kind="fee-receipt"
              id={receipt.id}
              fileName={`Receipt-${receipt.number.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`}
              mobile={account.student.guardians.find((g) => g.mobile)?.mobile}
              tellApp={receipt.status === "valid"}
            />
            )
          }
        >
          <ReceiptSheet account={account} payment={receipt} />
        </DocumentDialog>
      )}
      {dialog?.kind === "total" && (
        <DocumentDialog
          title="Total receipt"
          compact
          onClose={close}
          actions={
            sends && (
              <PaperActions
                kind="fee-total"
                id={account.student.id}
                sub={account.year.id}
                fileName={`Total-receipt-${account.student.name.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`}
                mobile={account.student.guardians.find((g) => g.mobile)?.mobile}
              />
            )
          }
        >
          <TotalReceiptSheet account={account} />
        </DocumentDialog>
      )}
      {dialog?.kind === "bill" && (
        <DocumentDialog
          title="Fee bill"
          compact
          onClose={close}
          actions={
            sends && (
            <PaperActions
              kind="fee-bill"
              id={account.student.id}
              sub={account.year.id}
              fileName={`Fee-bill-${account.student.name.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`}
              mobile={account.student.guardians.find((g) => g.mobile)?.mobile}
            />
            )
          }
        >
          <BillSheet account={account} />
        </DocumentDialog>
      )}
    </div>
  );
}
