import { useState } from "react";
import { BadgePercent, CircleCheck } from "lucide-react";
import { useCan } from "../../../hooks/useCan";
import { useReadOnlyYear } from "../../../hooks/useReadOnlyYear";
import { useGetFeeAccountQuery } from "../../../redux/api/feesApi";
import { rupees } from "../../../utils/fees";
import type { FeeAccount } from "../../../types";

/**
 * The concession in a few words (2026-12-27, owner: "bas ye batao kitne % ka concession hua, fees pehle kitni thi aur ab kitni"): "11% concession:
 * ₹11,500 → ₹10,791", or "₹709 concession: ..." for one in rupees. The fees page keeps the full words (which fees, of what).
 */
const shortConcession = (account: FeeAccount) => {
  const d = account.discount!;
  const after = account.totals.total;
  const before = Math.round((after + d.amount) * 100) / 100;
  return `${d.mode === "percent" ? `${d.value}%` : rupees(d.amount)} concession: ${rupees(before)} → ${rupees(after)}`;
};
import { Button } from "../../ui/Button";
import { DiscountDialog } from "../../fees/AccountDialogs";
import { FEES_SEEN_BY } from "./StudentFeesCard";

/**
 * The fee concession of a student (2026-12-27, owner: given here, the student's fees are that much less): the one of their fees this session,
 * read with the same request as the Fees card under the details (nothing more is asked). `note`: what was typed in the old "Fee concession"
 * box (an Excel or an older form), shown until a concession is given; it never changed the money.
 */
export function ConcessionValue({ studentId, note }: { studentId: string; note: string | null }) {
  const can = useCan();
  const sees = can(...FEES_SEEN_BY);
  const res = useGetFeeAccountQuery({ studentId }, { skip: !sees });
  const account = res.data?.data;
  const dim = (text: string) => <span className="font-normal text-foreground-muted">{text}</span>;
  if (!sees) return dim("Not given");
  if (account?.discount) return <>{shortConcession(account)}</>;
  return note ? dim(`Note: ${note}`) : dim("Not given");
}

/**
 * In the Fees and transport Edit window: the concession as it stands and Give / Change concession, the same window as on the student's fees page,
 * for whoever manages the fees in the running year. Saved by that window on its own (it is not a box of this form): so the Save of the More
 * details window stays dim for it, and "Saved" shows here once it is saved (2026-12-27, owner: "Save button kyu disable h?").
 */
export function ConcessionBlock({ studentId }: { studentId: string }) {
  const can = useCan();
  const readOnly = useReadOnlyYear();
  const sees = can(...FEES_SEEN_BY);
  const res = useGetFeeAccountQuery({ studentId }, { skip: !sees });
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const account = res.data?.data;
  if (!sees || !account) return null;
  const mayChange = can("fees.manage") && !readOnly && account.year.status === "active";
  const given = account.discount;
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-foreground">Fee concession</p>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2.5">
        <p className="min-w-0 text-sm text-foreground">
          {given ? (
            <>
              <span className="font-semibold">{shortConcession(account)}</span>
              <span className="text-foreground-muted">{` · ${given.reason}`}</span>
            </>
          ) : (
            <span className="text-foreground-muted">No concession.</span>
          )}
        </p>
        <div className="flex items-center gap-3">
          {saved && (
            <span role="status" className="inline-flex items-center gap-1 text-sm font-semibold text-success">
              <CircleCheck className="size-4" aria-hidden />
              Saved
            </span>
          )}
          {mayChange && account.lines.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
              <BadgePercent className="size-4" aria-hidden />
              {given ? "Change concession" : "Give concession"}
            </Button>
          )}
        </div>
      </div>
      {open && <DiscountDialog account={account} view={{ studentId }} onClose={() => setOpen(false)} onSaved={() => setSaved(true)} />}
    </div>
  );
}
