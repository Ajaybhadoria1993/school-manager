import { Link } from "react-router";
import { ArrowRight, IndianRupee } from "lucide-react";
import { useCan } from "../../../hooks/useCan";
import { useGetFeeAccountQuery } from "../../../redux/api/feesApi";
import { formatDay } from "../../../utils/academicYear";
import { getApiError } from "../../../utils/apiErrors";
import { nextFee, rupees } from "../../../utils/fees";
import { cn } from "../../../utils/helpers";
import { Card } from "../../ui/Card";
import { Skeleton } from "../../ui/Skeleton";
import { waitingIn } from "../../../constants/fees";

/** Who sees a student's fees on their page: whoever may look at the fees (the school admin, the principal, the accountant, reception, the vice principal, the director); never a teacher. */
export const FEES_SEEN_BY = ["fees.view", "fees.collect", "fees.manage"] as const;

function Figure({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "green" | "orange" | "purple" }) {
  return (
    <div className={cn("rounded-xl px-3 py-2.5", tone === "green" ? "bg-success-soft" : tone === "orange" ? "bg-warning-soft" : tone === "purple" ? "bg-primary-soft" : "bg-surface-muted")}>
      <dt className="text-xs font-semibold text-foreground-muted">{label}</dt>
      <dd className="text-lg font-bold tabular-nums">{value}</dd>
      {hint && <dd className="text-xs font-medium text-foreground-secondary">{hint}</dd>}
    </div>
  );
}

/**
 * On a student's page, under their details (2026-12-07, owner: "kitna bhar gaye, kitni bachi, next kab dena hai, aur button jisse seedha
 * us student ki fees par pahunch jaye"): this year's fees in four figures, and Open fees to the student's fee page. One request, made only for
 * whoever may see the fees.
 */
export function StudentFeesCard({ studentId }: { studentId: string }) {
  const can = useCan();
  const sees = can(...FEES_SEEN_BY);
  const res = useGetFeeAccountQuery({ studentId }, { skip: !sees });
  if (!sees) return null;
  const account = res.data?.data;
  const t = account?.totals;
  const next = account ? nextFee(account.lines) : null;

  return (
    <Card className="p-5" role="region" aria-label="Fees">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-section-heading flex items-center gap-2.5">
          <span aria-hidden className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-deep">
            <IndianRupee className="size-4.5" />
          </span>
          {account ? `Fees ${account.year.name}` : "Fees"}
        </h2>
        <Link
          to={`/fees/students/${studentId}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 text-sm font-semibold text-foreground hover:border-primary/50 hover:text-primary-deep"
        >
          Open fees
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      {res.error ? (
        // A student with no fees this year is a 404 with the server's words: said plainly, not as a fault.
        <p className={cn("mt-4 text-sm", getApiError(res.error)?.status === 404 ? "text-foreground-secondary" : "text-danger")}>{getApiError(res.error)?.message ?? "Could not load the fees."}</p>
      ) : !account || !t ? (
        <Skeleton className="mt-4 h-20 rounded-xl" />
      ) : account.lines.length === 0 && t.paid === 0 ? (
        <p className="mt-4 text-sm text-foreground-secondary">No fees are set for this student this year.</p>
      ) : (
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Figure label="Total fee" value={rupees(t.total)} hint={t.discount > 0 ? `${rupees(t.discount)} discount` : undefined} />
          <Figure label="Paid" value={rupees(t.paid)} tone="green" hint={t.pending > 0 ? `${rupees(t.pending)} by ${waitingIn(account.payments)}, not cleared` : undefined} />
          <Figure label="Still to pay" value={rupees(t.due)} tone="orange" hint={t.dueNow > 0 ? `${rupees(t.dueNow)} to pay now${t.late > 0 ? `, ${rupees(t.late)} late` : ""}` : undefined} />
          <Figure
            label="Next fee"
            value={next ? rupees(next.amount) : t.due > 0 ? "Due now" : "All paid"}
            tone="purple"
            hint={next ? `Due on ${formatDay(next.dueDate)}` : t.due > 0 ? "Nothing more later this year" : undefined}
          />
        </dl>
      )}
    </Card>
  );
}
