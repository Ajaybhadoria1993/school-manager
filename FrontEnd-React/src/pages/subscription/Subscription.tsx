import { useState } from "react";
import { BadgeCheck, CalendarRange, CheckCircle2, CreditCard, GraduationCap, Repeat } from "lucide-react";
import { AppModal, ModalError } from "../../components/ui/AppModal";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DownloadPaper } from "../../components/accounts/DownloadPaper";
import { PlanNote } from "../../components/subscription/PlanNote";
import { PageHeader } from "../../components/ui/PageHeader";
import { Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, Table, Td, Th, Thead, Tr } from "../../components/ui/Table";
import { useToast } from "../../components/ui/toast-context";
import { SUBSCRIPTION_FEATURES } from "../../constants/subscriptionFeatures";
import { useReadSessionAgain } from "../../hooks/usePermissionRefresh";
import { useConfirmOrderMutation, useGetSubscriptionQuery, useMakeOrderMutation } from "../../redux/api/subscriptionApi";
import type { BillingCycle, SubscriptionOrder, SubscriptionOverview, SubscriptionPayment } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { rupees } from "../../utils/fees";
import { cn, formatDate } from "../../utils/helpers";
import { withPlan } from "../../utils/subscription";

const CYCLE_NAME: Record<BillingCycle, string> = { monthly: "Monthly", yearly: "Yearly" };
const period = (p: { from: string | null; to: string | null }) => (p.from && p.to ? `${formatDate(p.from)} to ${formatDate(p.to)}` : "");

/**
 * The school's subscription (school administrator only): what it is for and how it stands, the monthly and the yearly price for the students
 * the school has, everything it includes, and the payments made.
 */
export default function SubscriptionPage() {
  const { data, isError } = useGetSubscriptionQuery();
  const overview = data?.data;

  return (
    <div className="space-y-5">
      <PageHeader title="Subscription" />
      {isError && <ModalError message="Could not load the subscription." />}
      {!overview && !isError && <Skeleton className="h-40 w-full" />}
      {overview && <Overview overview={overview} />}
    </div>
  );
}

function Overview({ overview }: { overview: SubscriptionOverview }) {
  const [makeOrder, making] = useMakeOrderMutation();
  const [order, setOrder] = useState<SubscriptionOrder | null>(null);
  const [done, setDone] = useState<SubscriptionPayment | null>(null);
  const { push } = useToast();

  const start = (cycle: BillingCycle) =>
    void makeOrder(cycle)
      .unwrap()
      .then(
        (res) => setOrder(res.data),
        (err) => push("error", getApiError(err)?.message ?? "Could not start the payment.")
      );

  return (
    <>
      <Standing overview={overview} />

      {!overview.priceSet ? (
        <Card className="p-5 text-sm text-foreground-muted">The price is not set yet.</Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(["monthly", "yearly"] as const).map((cycle) => (
            <Plan key={cycle} cycle={cycle} overview={overview} busy={making.isLoading} onChoose={() => start(cycle)} />
          ))}
        </div>
      )}

      <Card className="p-5">
        <h2 className="text-base font-semibold text-foreground">What's included</h2>
        <ul className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {SUBSCRIPTION_FEATURES.map((feature) => (
            <li key={feature.title} className="flex gap-2.5">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              <div>
                <p className="text-sm font-semibold text-foreground">{feature.title}</p>
                <p className="text-xs text-foreground-muted">{feature.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Payment history</h2>
        {overview.payments.length === 0 ? (
          <Card>
            <EmptyState title="No payments yet" />
          </Card>
        ) : (
          <Table>
            <Thead>
              <tr>
                <Th>Receipt</Th>
                <Th>Paid on</Th>
                <Th>Plan</Th>
                <Th>Students</Th>
                <Th>Amount</Th>
                <Th>Covers</Th>
                <Th>
                  <span className="sr-only">Download</span>
                </Th>
              </tr>
            </Thead>
            <tbody>
              {overview.payments.map((p) => (
                <Tr key={p.id}>
                  <Td>{p.number}</Td>
                  <Td>{p.paidOn ? formatDate(p.paidOn) : "-"}</Td>
                  <Td>{CYCLE_NAME[p.cycle]}</Td>
                  <Td>{p.students}</Td>
                  <Td>{rupees(p.amount)}</Td>
                  <Td>{period(p)}</Td>
                  <Td>
                    <DownloadPaper kind="subscription-receipt" id={p.id} number={p.number} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      {order && (
        <PayDialog
          order={order}
          overview={overview}
          onClose={() => setOrder(null)}
          onPaid={(payment) => {
            setOrder(null);
            setDone(payment);
          }}
        />
      )}
      {done && <DoneDialog payment={done} overview={overview} onClose={() => setDone(null)} />}
    </>
  );
}

const freeOf = ({ state, freeFrom, freeTill }: SubscriptionOverview) => (state === "free" ? { from: freeFrom, till: freeTill } : undefined);

/** What the subscription is for, and how it stands today. */
function Standing({ overview }: { overview: SubscriptionOverview }) {
  const { state, daysLeft } = overview;
  const badge = state === "free" ? { tone: "info" as const, label: "Free period" } : state === "paid" ? { tone: "success" as const, label: "Active" } : { tone: "danger" as const, label: "Payment due" };
  const line =
    state === "free" ? `Free till ${formatDate(overview.freeTill)}` : state === "paid" ? `Paid till ${formatDate(overview.validTill)}` : `Ended on ${formatDate(overview.validTill)}`;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 p-5">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
          <GraduationCap className="size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-foreground">EduShiksha School ERP</h2>
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </div>
          <p className="text-sm text-foreground-muted">All modules for your whole school, charged by the number of active students.</p>
        </div>
        <div className="sm:text-right">
          <p className="text-base font-semibold text-foreground">{line}</p>
          {daysLeft >= 0 && (
            <p className="text-sm text-foreground-muted">
              {daysLeft} {daysLeft === 1 ? "day" : "days"} left
            </p>
          )}
        </div>
      </div>
      {(state === "free" || (state === "paid" && overview.upcoming.length > 0)) && (
        <div className="px-5 pb-5">
          <PlanNote free={freeOf(overview)} running={overview.running} plans={overview.upcoming} />
        </div>
      )}
      <dl className="grid divide-y divide-border border-t border-border bg-background sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <Figure label="Active students" value={String(overview.students)} />
        <Figure label="Price per student, per month" value={overview.rate === null ? "-" : rupees(overview.rate)} />
      </dl>
    </Card>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-5 py-3">
      <dt className="text-xs font-medium uppercase tracking-wide text-foreground-muted">{label}</dt>
      <dd className="text-xl font-bold text-foreground">{value}</dd>
    </div>
  );
}

function Plan({ cycle, overview, busy, onChoose }: { cycle: BillingCycle; overview: SubscriptionOverview; busy: boolean; onChoose: () => void }) {
  // The plan of today is the current one; one paid for that has not started is marked with its first day.
  const running = overview.state === "paid" && overview.running?.cycle === cycle;
  const coming = overview.upcoming.find((p) => p.cycle === cycle);
  const tag = running ? "Current plan" : coming ? `Starts ${formatDate(coming.from)}` : null;
  const last = overview.plan === cycle && overview.state !== "due";
  const amount = overview[cycle] ?? 0;
  const saved = cycle === "yearly" ? Math.round((overview.monthly ?? 0) * 12 - amount) : 0;
  const Icon = cycle === "yearly" ? CalendarRange : Repeat;
  const verb = last ? "Renew" : "Subscribe";

  return (
    <article className={cn("relative flex flex-col rounded-[var(--radius-card)] border bg-surface p-6 shadow-card", tag ? "border-success ring-1 ring-success" : "border-border")}>
      {tag && (
        <Badge tone="success" className="absolute -top-3 right-5">
          {tag}
        </Badge>
      )}
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
        <div>
          <h2 className="text-base font-bold text-foreground">{CYCLE_NAME[cycle]}</h2>
          <p className="text-sm text-foreground-muted">{cycle === "yearly" ? "Pay once for 12 months" : "Pay month by month"}</p>
        </div>
      </div>
      <p className="mt-5 flex items-baseline gap-2">
        {saved > 0 && <span className="text-lg text-foreground-muted line-through">{rupees((overview.monthly ?? 0) * 12)}</span>}
        <span className="text-4xl font-extrabold text-foreground">{rupees(amount)}</span>
        <span className="text-sm font-semibold text-foreground-muted">/ {cycle === "yearly" ? "year" : "month"}</span>
      </p>
      {/* One height for both cards: the saving line is the yearly card's, an empty line the monthly one's. */}
      <p className="mt-1 min-h-5 text-sm font-semibold text-success">{saved > 0 ? `Save ${rupees(saved)} a year (${overview.yearlyDiscountPercent}% off)` : ""}</p>
      <dl className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-foreground-muted">For</dt>
          <dd className="font-semibold text-foreground">
            {overview.students} students × {rupees(overview.rate ?? 0)}
            {cycle === "yearly" ? " × 12" : ""}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-foreground-muted">Covers</dt>
          <dd className="text-right font-semibold text-foreground">{period(overview.next[cycle])}</dd>
        </div>
      </dl>
      <Button type="button" className="mt-5 w-full" variant={cycle === "yearly" ? "primary" : "outline"} onClick={onChoose} disabled={!overview.canPay || overview.students === 0 || busy}>
        {verb} {cycle}
      </Button>
    </article>
  );
}

/** Step 2 of paying. Until Razorpay is added, "Pay" is a test step: the server marks the order paid and no money moves. */
function PayDialog({
  order,
  overview,
  onClose,
  onPaid,
}: {
  order: SubscriptionOrder;
  overview: SubscriptionOverview;
  onClose: () => void;
  onPaid: (payment: SubscriptionPayment) => void;
}) {
  const [confirm, confirming] = useConfirmOrderMutation();
  const [failed, setFailed] = useState<string | null>(null);
  const readSessionAgain = useReadSessionAgain();

  const pay = () =>
    void confirm(order.id)
      .unwrap()
      .then(
        (res) => {
          // The warning and the dashboard go by the session.
          void readSessionAgain();
          onPaid(res.data);
        },
        (err) => setFailed(getApiError(err)?.message ?? "The payment did not go through.")
      );

  return (
    <AppModal
      title="Confirm payment"
      icon={CreditCard}
      size="sm"
      busy={confirming.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={confirming.isLoading}>
            Cancel
          </Button>
          <Button type="button" onClick={pay} loading={confirming.isLoading}>
            Pay {rupees(order.amount)}
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground">
        {CYCLE_NAME[order.cycle]}: {order.students} students × {rupees(order.rate)}
        {order.cycle === "yearly" ? " × 12 months" : ""}
        {order.discountPercent > 0 ? `, ${order.discountPercent}% off` : ""}
      </p>
      {overview.state === "due" ? (
        <p className="text-sm text-foreground-muted">{period(order)}</p>
      ) : (
        <PlanNote free={freeOf(overview)} running={overview.running} plans={withPlan(overview.upcoming, order)} />
      )}
      {overview.testMode && <p className="text-sm font-medium text-warning">Test payment: no money is taken.</p>}
      <ModalError message={failed} />
    </AppModal>
  );
}

/** After paying: what was paid, and when the plan runs (in the free time, that it has not started yet). */
function DoneDialog({ payment, overview, onClose }: { payment: SubscriptionPayment; overview: SubscriptionOverview; onClose: () => void }) {
  const { from, to, cycle } = payment;
  // Read again after paying, the page may or may not count this payment yet: it is put among the coming ones once either way. A payment
  // made after the cover was over starts today, so it is the running one and there is nothing to wait for.
  const later = from && to && (overview.state === "free" || (overview.running && overview.running.from !== from));

  return (
    <AppModal title="Subscription done" icon={BadgeCheck} size="sm" onClose={onClose} footer={<Button type="button" onClick={onClose}>OK</Button>}>
      <p className="text-sm font-semibold text-foreground">
        Paid {rupees(payment.amount)}
        {payment.number ? ` (receipt ${payment.number})` : ""}
      </p>
      {later ? (
        <PlanNote free={freeOf(overview)} running={overview.running} plans={withPlan(overview.upcoming, { cycle, from, to })} />
      ) : (
        <p className="text-sm text-foreground-muted">
          {CYCLE_NAME[cycle]} plan: {period(payment)}
        </p>
      )}
    </AppModal>
  );
}
