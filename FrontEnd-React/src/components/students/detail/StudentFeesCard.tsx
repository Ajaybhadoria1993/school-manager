import { Link } from "react-router";
import { ArrowRight, IndianRupee } from "lucide-react";
import { useCan } from "../../../hooks/useCan";
import { useGetFeeAccountQuery } from "../../../redux/api/feesApi";
import { formatDay } from "../../../utils/academicYear";
import { getApiError } from "../../../utils/apiErrors";
import { nextFee, rupees } from "../../../utils/fees";
import { cn } from "../../../utils/helpers";
import { TONES } from "../../../constants/tones";
import { Badge } from "../../ui/Badge";
import { Card } from "../../ui/Card";
import { Skeleton } from "../../ui/Skeleton";
import { waitingIn } from "../../../constants/fees";
import { StudentTags } from "../StudentTags";

/** Who sees a student's fees on their page: whoever may look at the fees (the school admin, the principal, the accountant, reception, the vice principal, the director); never a teacher. */
export const FEES_SEEN_BY = ["fees.view", "fees.collect", "fees.manage"] as const;

const FIGURE = {
  plain: { box: "border-border", bar: "bg-foreground-muted/50", value: "text-foreground" },
  green: { box: "border-success-line", bar: "bg-success", value: "text-success" },
  orange: { box: "border-warning-line", bar: "bg-orange", value: "text-warning" },
  red: { box: "border-danger-line", bar: "bg-danger", value: "text-danger" },
  purple: { box: "border-primary/30", bar: "bg-primary", value: "text-primary-deep" },
};

function Figure({ label, value, hint, tone = "plain" }: { label: string; value: string; hint?: string; tone?: keyof typeof FIGURE }) {
  const look = FIGURE[tone];
  return (
    <div className={cn("relative overflow-hidden rounded-xl border bg-surface py-3 pl-5 pr-3 shadow-sm", look.box)}>
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5", look.bar)} />
      <dt className="text-xs font-semibold text-foreground-muted">{label}</dt>
      <dd className={cn("mt-0.5 text-xl font-extrabold tabular-nums", look.value)}>{value}</dd>
      {hint && <dd className="text-xs font-medium text-foreground-secondary">{hint}</dd>}
    </div>
  );
}

/**
 * On a student's page, under their details (2026-12-07, owner: "kitna bhar gaye, kitni bachi, next kab dena hai, aur button jisse seedha
 * us student ki fees par pahunch jaye"): this year's fees in four figures, and Open fees to the student's fee page. One request, made only for
 * whoever may see the fees. The one card of the page that stands out (2027-01-01, owner): a blue frame, how the fees stand beside the title, and
 * a filled button.
 */
export function StudentFeesCard({ studentId }: { studentId: string }) {
  const can = useCan();
  const sees = can(...FEES_SEEN_BY);
  const res = useGetFeeAccountQuery({ studentId }, { skip: !sees });
  if (!sees) return null;
  const account = res.data?.data;
  const t = account?.totals;
  const next = account ? nextFee(account.lines) : null;
  const none = !!account && !!t && account.lines.length === 0 && t.paid === 0;
  // How the fees stand, in two words beside the title.
  const stands = !account || !t ? null : none ? null : t.late > 0 ? { tone: "danger" as const, text: "Late" } : t.dueNow > 0 ? { tone: "warning" as const, text: "Fee due" } : t.due > 0 ? { tone: "info" as const, text: "Nothing due now" } : { tone: "success" as const, text: "Fully paid" };

  return (
    <Card className="border-2 border-primary! bg-primary-soft/60! p-5 ring-4 ring-primary/10" role="region" aria-label="Fees">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-section-heading flex items-center gap-2.5">
            <span aria-hidden className={cn("flex size-10 items-center justify-center rounded-xl", TONES.primary.gradient)}>
              <IndianRupee className="size-5" />
            </span>
            {account ? `Fees ${account.year.name}` : "Fees"}
          </h2>
          <StudentTags id={studentId} className="ml-0" />
          {stands && <Badge tone={stands.tone}>{stands.text}</Badge>}
        </div>
        <Link
          to={`/fees/students/${studentId}`}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-[0_4px_10px_-2px_rgb(37_99_235/0.4)] transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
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
      ) : none ? (
        <p className="mt-4 rounded-xl border border-border bg-surface px-4 py-3 text-sm font-semibold text-foreground-secondary">No fees are set for this student this year.</p>
      ) : (
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Figure label="Total fee" value={rupees(t.total)} hint={t.discount > 0 ? `${rupees(t.discount)} discount` : undefined} />
          <Figure label="Paid" value={rupees(t.paid)} tone="green" hint={t.pending > 0 ? `${rupees(t.pending)} by ${waitingIn(account.payments)}, not cleared` : undefined} />
          <Figure label="Still to pay" value={rupees(t.due)} tone={t.late > 0 ? "red" : t.due > 0 ? "orange" : "green"} hint={t.dueNow > 0 ? `${rupees(t.dueNow)} to pay now${t.late > 0 ? `, ${rupees(t.late)} late` : ""}` : undefined} />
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
