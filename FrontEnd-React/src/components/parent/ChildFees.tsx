import { useState } from "react";
import { IndianRupee, Printer, ReceiptText } from "lucide-react";
import { useGetChildFeesQuery } from "../../redux/api/parentApi";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { DocumentDialog } from "../documents/DocumentDialog";
import { BillSheet, ReceiptSheet } from "../fees/FeeSheets";
import { LineStatusBadge } from "../fees/LineStatusBadge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";

/**
 * On the child's page: the fees of the year (an earlier year when something of it is left), what is paid and what is to be paid, every fee
 * with its date, and each receipt to read, print or save as a PDF.
 */
export function ChildFees({ childId }: { childId: string }) {
  const [yearId, setYearId] = useState("");
  const res = useGetChildFeesQuery({ id: childId, yearId: yearId || undefined });
  const [open, setOpen] = useState<{ receipt: string } | { bill: true } | null>(null);
  const account = res.currentData?.data;
  const receipt = open && "receipt" in open ? account?.payments.find((p) => p.id === open.receipt) : undefined;

  return (
    <section aria-label="Fees" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-section-heading flex items-center gap-2">
          <IndianRupee className="size-5 text-primary" aria-hidden />
          Fees
        </h2>
        {account && account.years.length > 1 && (
          <div className="ml-auto w-40">
            <Select aria-label="Fee year" value={account.year.id} options={account.years.map((y) => ({ value: y.id, label: y.name }))} onChange={setYearId} />
          </div>
        )}
        {account && (
          <Button variant="outline" size="sm" className={cn(account.years.length <= 1 && "ml-auto")} onClick={() => setOpen({ bill: true })}>
            <Printer className="size-4" aria-hidden />
            Fee bill
          </Button>
        )}
      </div>

      {!account ? (
        res.error ? (
          <Card className="px-5 py-8 text-center text-sm text-foreground-muted">{getApiError(res.error)?.status === 404 ? "No fees yet" : (getApiError(res.error)?.message ?? "Could not load the fees.")}</Card>
        ) : (
          <Skeleton className="h-40 rounded-2xl" />
        )
      ) : (
        <Card className="overflow-hidden">
          <dl className="grid grid-cols-3 divide-x divide-surface-muted border-b border-border text-center">
            {(
              [
                ["Total fee", account.totals.total, ""],
                ["Paid", account.totals.paid, "text-success"],
                ["To pay now", account.totals.dueNow, account.totals.dueNow > 0 ? "text-danger" : ""],
              ] as const
            ).map(([label, value, tone]) => (
              <div key={label} className="px-2 py-3">
                <dt className="text-xs text-foreground-muted">{label}</dt>
                <dd className={cn("text-lg font-bold tabular-nums", tone)}>{rupees(value)}</dd>
              </div>
            ))}
          </dl>
          {account.lines.length === 0 ? (
            <p className="px-4 py-5 text-sm text-foreground-muted">No fees yet</p>
          ) : (
            <ul aria-label="Fees to pay" className="divide-y divide-surface-muted">
              {account.lines.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{l.name}</span>
                    <span className="block text-xs text-foreground-muted">{`Due ${formatDay(l.dueDate)}`}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{rupees(l.status === "paid" ? l.paid : l.due)}</span>
                  <LineStatusBadge status={l.status} />
                </li>
              ))}
            </ul>
          )}
          {account.payments.length > 0 && (
            <ul aria-label="Receipts" className="divide-y divide-surface-muted border-t border-border">
              {account.payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{p.number}</span>
                    <span className="block text-xs text-foreground-muted">{formatDay(p.paidOn)}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{rupees(p.amount)}</span>
                  <Button variant="outline" size="sm" aria-label={`Receipt ${p.number}`} onClick={() => setOpen({ receipt: p.id })}>
                    <ReceiptText className="size-4" aria-hidden />
                    Receipt
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {account && receipt && (
        <DocumentDialog title={`Receipt ${receipt.number}`} onClose={() => setOpen(null)}>
          <ReceiptSheet account={account} payment={receipt} />
        </DocumentDialog>
      )}
      {account && open && "bill" in open && (
        <DocumentDialog title="Fee bill" onClose={() => setOpen(null)}>
          <BillSheet account={account} />
        </DocumentDialog>
      )}
    </section>
  );
}
