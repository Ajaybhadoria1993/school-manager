import { useState } from "react";
import { BadgeCheck, CalendarRange, CheckCircle2, CreditCard, GraduationCap, Minus, Repeat, Sparkles, XCircle } from "lucide-react";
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
import { BASIC_NOT_INCLUDED, SUBSCRIPTION_FEATURES } from "../../constants/subscriptionFeatures";
import { useReadSessionAgain } from "../../hooks/usePermissionRefresh";
import { useConfirmOrderMutation, useGetSubscriptionQuery, useMakeOrderMutation } from "../../redux/api/subscriptionApi";
import type { BillingCycle, Quote, SubscriptionOrder, SubscriptionOverview, SubscriptionPayment } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { rupees } from "../../utils/fees";
import { cn, formatDate } from "../../utils/helpers";
import { payWithRazorpay } from "../../utils/razorpayCheckout";
import { tierName, withPlan } from "../../utils/subscription";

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

  // A Pro order is only the cycle; Basic says so, and whether the add-on is taken.
  const start = (cycle: BillingCycle, basic?: { addon: boolean } | "addonOnly") =>
    void makeOrder(basic === "addonOnly" ? { cycle, tier: "basic", addonOnly: true } : basic ? { cycle, tier: "basic", addon: basic.addon } : { cycle })
      .unwrap()
      .then(
        (res) => setOrder(res.data),
        (err) => push("error", getApiError(err)?.message ?? "Could not start the payment.")
      );

  return (
    <>
      <Standing overview={overview} />

      {overview.priceSet && overview.students > 0 && <YourPrice overview={overview} />}

      {!overview.priceSet ? (
        <Card className="p-5 text-sm text-foreground-muted">The price is not set yet.</Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(["monthly", "yearly"] as const).map((cycle) => (
            <Plan key={cycle} cycle={cycle} overview={overview} busy={making.isLoading} onChoose={() => start(cycle)} />
          ))}
        </div>
      )}

      {overview.addonNow && <AddonNow addon={overview.addonNow} gstPercent={overview.plans?.gstPercent ?? 0} students={overview.students} busy={making.isLoading} canPay={overview.canPay} onChoose={() => start("yearly", "addonOnly")} />}

      {overview.plans?.basic?.yearly && <BasicPlan basic={overview.plans.basic} gstPercent={overview.plans.gstPercent} students={overview.students} busy={making.isLoading} canPay={overview.canPay} onChoose={(addon) => start("yearly", { addon })} />}

      {overview.plans?.basic?.yearly && <Compare plans={overview.plans} basic={overview.plans.basic} />}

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

      {overview.priceSet && <HowItWorks overview={overview} />}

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
                <Th>Type</Th>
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
                  <Td>{p.kind === "addon" ? "Rest of plan" : CYCLE_NAME[p.cycle]}</Td>
                  <Td>{tierName(p)}</Td>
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
            <h2 className="text-lg font-bold text-foreground">EduCentrex School ERP</h2>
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
  const quote = overview.plans?.pro[cycle] ?? null;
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
      {quote && quote.gst > 0 && <GstLines quote={quote} gstPercent={overview.plans?.gstPercent ?? 0} />}
      <Button type="button" className="mt-5 w-full" variant={cycle === "yearly" ? "primary" : "outline"} onClick={onChoose} disabled={!overview.canPay || overview.students === 0 || busy}>
        {verb} {cycle}
      </Button>
    </article>
  );
}

/** "How much will it be for us?", in plain words: the active students, and the final amount of every plan worked out for them. */
function YourPrice({ overview }: { overview: SubscriptionOverview }) {
  const { students, plans } = overview;
  const gst = plans?.gstPercent ?? 0;
  const basic = plans?.basic?.yearly ? plans.basic : null;
  const monthly = overview.monthly ?? 0;
  const yearly = overview.yearly ?? 0;
  const withGst = (quote?: Quote | null) => (quote && quote.gst > 0 ? ` With ${gst}% GST, you pay ${rupees(quote.total)}.` : "");
  const addonBase = basic?.yearlyWithAddon && basic.yearly ? basic.yearlyWithAddon.base - basic.yearly.base : 0;

  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-foreground">Your price</h2>
      <p className="mt-1 text-sm text-foreground-muted">
        Your school has <span className="font-semibold text-foreground">{students} active {students === 1 ? "student" : "students"}</span> today. The price below is worked out for them. If your students go up
        or down, the price changes with them when you pay next.
      </p>
      <ul className="mt-4 space-y-3 text-sm text-foreground">
        <li>
          <span className="font-semibold">Pro (everything included).</span> Each student costs {rupees(overview.rate ?? 0)} a month. {students} students × {rupees(overview.rate ?? 0)} ={" "}
          <span className="font-semibold">{rupees(monthly)} a month</span>, or <span className="font-semibold">{rupees(yearly)} a year</span> if you pay for the whole year at once{overview.yearlyDiscountPercent > 0 ? ` (${overview.yearlyDiscountPercent}% off)` : ""}.
          {withGst(plans?.pro.monthly)}
        </li>
        {basic?.yearly && (
          <li>
            <span className="font-semibold">Basic.</span> One price of <span className="font-semibold">{rupees(basic.yearly.base)} a year</span> for the whole school, however many students you have.
            Photo upload, document upload, WhatsApp messages and the bus map are not part of it.{withGst(basic.yearly)}
          </li>
        )}
        {basic?.yearlyWithAddon && basic.addonRate !== null && (
          <li>
            <span className="font-semibold">Basic with the add-on.</span> The add-on switches those four features on. It costs {rupees(basic.addonRate)} for each student, each month: {students} students ×{" "}
            {rupees(basic.addonRate)} × 12 months = {rupees(addonBase)}. Together with Basic, your final amount is{" "}
            <span className="font-semibold">{rupees(basic.yearlyWithAddon.base)} a year</span>.{withGst(basic.yearlyWithAddon)}
          </li>
        )}
      </ul>
    </Card>
  );
}

const rate = (q: Quote | null | undefined) => (q ? rupees(q.base) : "-");

/** The plans side by side: price, how it is paid and, feature by feature, what each one has. */
function Compare({ plans, basic }: { plans: NonNullable<SubscriptionOverview["plans"]>; basic: NonNullable<NonNullable<SubscriptionOverview["plans"]>["basic"]> }) {
  const hasAddon = basic.yearlyWithAddon !== null;
  const rows: { label: string; pro: string; basic: string; addon: string }[] = [
    { label: "Price", pro: "Per student, every month", basic: `${rate(basic.yearly)} a year, one price for the whole school`, addon: `${rate(basic.yearlyWithAddon)} a year (Basic + ${rupees(basic.addonRate ?? 0)} per student, per month)` },
    { label: "Paid", pro: "Monthly or yearly", basic: "Yearly", addon: "Yearly" },
    { label: "Students", pro: "Charged by the number of active students", basic: "Any number, the price stays the same", addon: "Add-on is charged by the number of active students" },
  ];
  const Mark = ({ on }: { on: boolean }) => (on ? <CheckCircle2 className="mx-auto size-4 text-success" aria-label="Included" /> : <Minus className="mx-auto size-4 text-foreground-muted" aria-label="Not included" />);

  return (
    <Card className="overflow-x-auto p-5">
      <h2 className="text-base font-semibold text-foreground">Compare plans</h2>
      <p className="mt-1 text-sm text-foreground-muted">Basic keeps the school running. Photos, documents, WhatsApp and the bus map are the four things it leaves out.</p>
      <table className="mt-4 w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left">
            <th className="py-2 pr-3 font-medium text-foreground-muted" />
            <th className="px-3 py-2 font-semibold text-foreground">Pro</th>
            <th className="px-3 py-2 font-semibold text-foreground">Basic</th>
            {hasAddon && <th className="px-3 py-2 font-semibold text-foreground">Basic + add-on</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-border align-top">
              <th className="py-2.5 pr-3 text-left font-medium text-foreground-muted">{row.label}</th>
              <td className="px-3 py-2.5 text-foreground">{row.pro}</td>
              <td className="px-3 py-2.5 text-foreground">{row.basic}</td>
              {hasAddon && <td className="px-3 py-2.5 text-foreground">{row.addon}</td>}
            </tr>
          ))}
          <tr className="border-b border-border">
            <th className="py-2.5 pr-3 text-left font-medium text-foreground-muted">All school modules</th>
            <td className="px-3 py-2.5 text-center"><Mark on /></td>
            <td className="px-3 py-2.5 text-center"><Mark on /></td>
            {hasAddon && <td className="px-3 py-2.5 text-center"><Mark on /></td>}
          </tr>
          {BASIC_NOT_INCLUDED.map((feature) => (
            <tr key={feature.title} className="border-b border-border last:border-b-0">
              <th className="py-2.5 pr-3 text-left font-medium text-foreground-muted">{feature.title}</th>
              <td className="px-3 py-2.5 text-center"><Mark on /></td>
              <td className="px-3 py-2.5 text-center"><Mark on={false} /></td>
              {hasAddon && <td className="px-3 py-2.5 text-center"><Mark on /></td>}
            </tr>
          ))}
        </tbody>
      </table>
      {plans.gstPercent > 0 && <p className="mt-3 text-xs text-foreground-muted">Prices are without GST. {plans.gstPercent}% GST is added when you pay.</p>}
    </Card>
  );
}

/** Plain answers to what a school asks before paying. */
function HowItWorks({ overview }: { overview: SubscriptionOverview }) {
  const gst = overview.plans?.gstPercent ?? 0;
  const basic = overview.plans?.basic?.yearly ? overview.plans.basic : null;
  const notes = [
    "Students counted are the active students of the whole school (all boards, mediums and branches). One school, one bill.",
    "A payment covers one month or one year from the day after what is already paid, or from today when the plan has ended. Paying early loses nothing.",
    "Changing between monthly and yearly: just pay for the other one. Your running plan is not cut short, the new one starts after it.",
    ...(gst > 0 ? [`${gst}% GST is added on top of every price. You see the price, the GST and the total before you pay, and the receipt shows all three.`] : []),
    ...(basic
      ? [
          "Basic is a yearly plan. Photo upload, document upload, WhatsApp messages and the bus tracking map stay switched off while it runs.",
          "Add-on: pay it with Basic, or add it later, and all four features come on together. It is charged for each active student, each month, for the 12 months.",
        ]
      : []),
    "If a plan ends, nothing is switched off. You see a reminder until you renew.",
  ];

  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-foreground">How billing works</h2>
      <ul className="mt-3 space-y-2">
        {notes.map((note) => (
          <li key={note} className="flex gap-2.5 text-sm text-foreground-muted">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            <span>{note}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** For a school on Basic: switch all four features on now, for the months its plan has left. */
function AddonNow({ addon, gstPercent, students, busy, canPay, onChoose }: { addon: NonNullable<SubscriptionOverview["addonNow"]>; gstPercent: number; students: number; busy: boolean; canPay: boolean; onChoose: () => void }) {
  const { quote } = addon;
  return (
    <Card className="border-primary p-6 ring-1 ring-primary">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
          <Sparkles className="size-5" aria-hidden />
        </span>
        <div>
          <h2 className="text-base font-bold text-foreground">Switch on all features now</h2>
          <p className="text-sm text-foreground-muted">Photo upload, document upload, WhatsApp and the bus tracking map, for the rest of your Basic plan</p>
        </div>
      </div>
      <p className="mt-4 text-sm text-foreground">
        Your Basic plan runs till {formatDate(addon.until)}, that is {addon.months} {addon.months === 1 ? "month" : "months"} from today. You have {students} active students, so it is {students} × {rupees(addon.rate)} ×{" "}
        {addon.months} {addon.months === 1 ? "month" : "months"} = <span className="font-semibold">{rupees(quote.base)}</span>. You pay only for the months left, and the features start as soon as you pay.
      </p>
      {quote.gst > 0 && <GstLines quote={quote} gstPercent={gstPercent} />}
      <Button type="button" className="mt-4" onClick={onChoose} disabled={!canPay || busy}>
        Add all features for {rupees(quote.total)}
      </Button>
    </Card>
  );
}

/** The GST on a price, and what is charged with it. */
function GstLines({ quote, gstPercent }: { quote: Quote; gstPercent: number }) {
  return (
    <dl className="mt-3 space-y-1 text-sm">
      <div className="flex justify-between gap-3">
        <dt className="text-foreground-muted">GST ({gstPercent}%)</dt>
        <dd className="font-semibold text-foreground">+ {rupees(quote.gst)}</dd>
      </div>
      <div className="flex justify-between gap-3">
        <dt className="text-foreground-muted">You pay</dt>
        <dd className="font-bold text-foreground">{rupees(quote.total)}</dd>
      </div>
    </dl>
  );
}

/** The flat yearly plan: what it leaves out, and the add-on (one price for all of it) that switches those features on. */
function BasicPlan({
  basic,
  gstPercent,
  students,
  busy,
  canPay,
  onChoose,
}: {
  basic: NonNullable<NonNullable<SubscriptionOverview["plans"]>["basic"]>;
  gstPercent: number;
  students: number;
  busy: boolean;
  canPay: boolean;
  onChoose: (addon: boolean) => void;
}) {
  const [addon, setAddon] = useState(false);
  const canAddon = basic.yearlyWithAddon !== null && basic.addonRate !== null;
  const quote = addon && basic.yearlyWithAddon ? basic.yearlyWithAddon : basic.yearly;
  if (!quote) return null;

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
            <Sparkles className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-base font-bold text-foreground">Basic</h2>
            <p className="text-sm text-foreground-muted">One price a year for the whole school, whatever the number of students</p>
          </div>
        </div>
        <p className="flex items-baseline gap-2">
          <span className="text-3xl font-extrabold text-foreground">{rupees(quote.base)}</span>
          <span className="text-sm font-semibold text-foreground-muted">/ year</span>
        </p>
      </div>

      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <div>
          <p className="text-sm font-semibold text-foreground">Everything in Pro, except</p>
          <ul className="mt-3 space-y-3">
            {BASIC_NOT_INCLUDED.map((feature) => (
              <li key={feature.title} className="flex gap-2.5">
                <XCircle className={cn("mt-0.5 size-4 shrink-0", addon ? "text-success" : "text-danger")} aria-hidden />
                <div>
                  <p className={"text-sm font-semibold text-foreground"}>{feature.title}</p>
                  <p className="text-xs text-foreground-muted">{feature.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-4">
          {canAddon && (
            <label className="flex cursor-pointer gap-3 rounded-lg border border-border p-4">
              <input type="checkbox" className="mt-1 size-4 accent-[var(--color-primary)]" checked={addon} onChange={(e) => setAddon(e.target.checked)} />
              <span>
                <span className="block text-sm font-semibold text-foreground">Add all four features</span>
                <span className="block text-xs text-foreground-muted">
                  {rupees(basic.addonRate ?? 0)} for each student, each month: {students} students × {rupees(basic.addonRate ?? 0)} × 12 = {rupees(basic.yearlyWithAddon ? basic.yearlyWithAddon.base - basic.yearly!.base : 0)} a year
                </span>
              </span>
            </label>
          )}
          {quote.gst > 0 && <GstLines quote={quote} gstPercent={gstPercent} />}
          <Button type="button" className="w-full" onClick={() => onChoose(addon)} disabled={!canPay || busy || (addon && students === 0)}>
            Subscribe Basic{addon ? " + add-on" : ""} yearly
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** Step 2 of paying. With Razorpay on, Razorpay's window takes the money and the server checks it; in the test step "Pay" marks the order paid and no money moves. */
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

  const [paying, setPaying] = useState(false);

  const settle = (proof: { razorpayPaymentId?: string; razorpaySignature?: string }) =>
    confirm({ id: order.id, ...proof })
      .unwrap()
      .then(
        (res) => {
          // The warning and the dashboard go by the session.
          void readSessionAgain();
          onPaid(res.data);
        },
        (err) => setFailed(getApiError(err)?.message ?? "The payment did not go through.")
      );

  const pay = () => {
    setFailed(null);
    if (!order.razorpay) return void settle({});
    setPaying(true);
    payWithRazorpay(order.razorpay, `EduCentrex ${tierName(order)} ${order.cycle} subscription`)
      .then(
        (result) => (result ? settle({ razorpayPaymentId: result.razorpay_payment_id, razorpaySignature: result.razorpay_signature }) : undefined),
        (err: unknown) => setFailed(err instanceof Error ? err.message : "The payment did not go through.")
      )
      .finally(() => setPaying(false));
  };
  const busy = confirming.isLoading || paying;

  return (
    <AppModal
      title="Confirm payment"
      icon={CreditCard}
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={pay} loading={busy}>
            Pay {rupees(order.amount)}
          </Button>
        </>
      }
    >
      {order.kind === "addon" ? (
        <p className="text-sm text-foreground">
          All features for the rest of your Basic plan, {order.students} students × {rupees(order.rate)} a month. Till {order.to ? formatDate(order.to) : ""}.
        </p>
      ) : order.tier === "basic" ? (
        <p className="text-sm text-foreground">
          {tierName(order)}, yearly{order.addon ? `: ${order.students} students on the add-on` : ""}
        </p>
      ) : (
        <p className="text-sm text-foreground">
          {CYCLE_NAME[order.cycle]}: {order.students} students × {rupees(order.rate)}
          {order.cycle === "yearly" ? " × 12 months" : ""}
          {order.discountPercent > 0 ? `, ${order.discountPercent}% off` : ""}
        </p>
      )}
      {order.gst !== undefined && order.gst > 0 && order.base !== undefined && (
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-foreground-muted">Price</dt>
            <dd className="font-semibold text-foreground">{rupees(order.base)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-foreground-muted">GST ({order.gstPercent ?? 0}%)</dt>
            <dd className="font-semibold text-foreground">{rupees(order.gst)}</dd>
          </div>
        </dl>
      )}
      {order.kind === "addon" ? null : overview.state === "due" ? (
        <p className="text-sm text-foreground-muted">{period(order)}</p>
      ) : (
        <PlanNote free={freeOf(overview)} running={overview.running} plans={withPlan(overview.upcoming, order)} />
      )}
      {overview.testMode && <p className="text-sm font-medium text-warning">Test payment: no money is taken.</p>}
      {order.razorpay && <p className="text-xs text-foreground-muted">You pay on Razorpay's secure window (UPI, cards, net banking).</p>}
      <ModalError message={failed} />
    </AppModal>
  );
}

/** After paying: what was paid, and when the plan runs (in the free time, that it has not started yet). */
function DoneDialog({ payment, overview, onClose }: { payment: SubscriptionPayment; overview: SubscriptionOverview; onClose: () => void }) {
  const { from, to, cycle } = payment;
  // Read again after paying, the page may or may not count this payment yet: it is put among the coming ones once either way. A payment
  // made after the cover was over starts today, so it is the running one and there is nothing to wait for.
  const later = payment.kind !== "addon" && from && to && (overview.state === "free" || (overview.running && overview.running.from !== from));

  return (
    <AppModal title="Subscription done" icon={BadgeCheck} size="sm" onClose={onClose} footer={<Button type="button" onClick={onClose}>OK</Button>}>
      <p className="text-sm font-semibold text-foreground">
        Paid {rupees(payment.amount)}
        {payment.number ? ` (receipt ${payment.number})` : ""}
      </p>
      {payment.kind === "addon" ? (
        <p className="text-sm text-foreground-muted">All features are on now, till {payment.to ? formatDate(payment.to) : ""}. They may take a minute to show everywhere.</p>
      ) : later ? (
        <PlanNote free={freeOf(overview)} running={overview.running} plans={withPlan(overview.upcoming, { cycle, from, to })} />
      ) : (
        <p className="text-sm text-foreground-muted">
          {tierName(payment)} {CYCLE_NAME[cycle].toLowerCase()} plan: {period(payment)}
        </p>
      )}
    </AppModal>
  );
}
