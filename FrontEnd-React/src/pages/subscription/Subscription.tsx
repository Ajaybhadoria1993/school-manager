import { useState } from "react";
import { BadgeCheck, CalendarRange, Check, CheckCircle2, CreditCard, GraduationCap, Repeat, Sparkles, UserPlus, X, XCircle } from "lucide-react";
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
import type { BillingCycle, ExtraStudentsDue, NewStudentsInfo, Quote, SubscriptionOrder, SubscriptionOverview, SubscriptionPayment } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { rupees } from "../../utils/fees";
import { cn, formatDate } from "../../utils/helpers";
import { payWithRazorpay } from "../../utils/razorpayCheckout";
import { tierName, withPlan } from "../../utils/subscription";

const CYCLE_NAME: Record<BillingCycle, string> = { monthly: "Monthly", yearly: "Yearly" };
/** "1 student", "40 students". */
const studentsOf = (n: number) => `${n} ${n === 1 ? "student" : "students"}`;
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
  // Which button started the order being made: only that one turns. The others look as they are; a click on one while an order is being
  // made is ignored (one order at a time).
  const [pressed, setPressed] = useState<string | null>(null);
  const pending = making.isLoading ? pressed : null;
  const { push } = useToast();

  // A Pro order is only the cycle; Basic says so, and whether the add-on is taken. New students: the server works out how many and the amount.
  const start = (button: string, cycle: BillingCycle, basic?: { addon: boolean } | "addonOnly" | "extraStudents") => {
    if (making.isLoading) return;
    setPressed(button);
    void makeOrder(
      basic === "extraStudents" ? { cycle, extraStudents: true } : basic === "addonOnly" ? { cycle, tier: "basic", addonOnly: true } : basic ? { cycle, tier: "basic", addon: basic.addon } : { cycle }
    )
      .unwrap()
      .then(
        (res) => setOrder(res.data),
        (err) => push("error", getApiError(err)?.message ?? "Could not start the payment.")
      );
  };

  return (
    <>
      <Standing overview={overview} />

      {overview.newStudents && <NewStudents info={overview.newStudents} owed={!!overview.extraStudents} />}

      {overview.extraStudents && <ExtraStudents due={overview.extraStudents} students={overview.students} gstPercent={overview.plans?.gstPercent ?? 0} pending={pending} canPay={overview.canPay} onPay={() => start("extra", "yearly", "extraStudents")} />}

      {overview.priceSet && overview.students === 0 && (
        <Card className="p-5 text-sm text-foreground-muted">
          Your school has no active students yet. Pro is priced for each student, so add your students first and the price will appear here. The Basic plan does not depend on the number of students.
        </Card>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {!overview.priceSet ? (
          <Card className="p-5 text-sm text-foreground-muted">The price is not set yet.<span className="mt-1 block">Pro, priced for each student, cannot be bought until EduCentrex sets it. Please contact EduCentrex.</span></Card>
        ) : (
          <ProSection overview={overview} pending={pending} onChoose={(cycle) => start(`pro-${cycle}`, cycle)} />
        )}
        {overview.plans?.basic?.yearly && overview.basicPaid && <BasicPaid paid={overview.basicPaid} />}
        {overview.plans?.basic?.yearly && !overview.basicPaid && <BasicPlan basic={overview.plans.basic} gstPercent={overview.plans.gstPercent} students={overview.students} pending={pending} canPay={overview.canPay} onChoose={(addon) => start("basic", "yearly", { addon })} />}
      </div>

      {overview.addonNow && <AddonNow addon={overview.addonNow} gstPercent={overview.plans?.gstPercent ?? 0} students={overview.students} pending={pending} canPay={overview.canPay} onChoose={(cycle) => start(`addon-${cycle}`, cycle, "addonOnly")} />}

      {overview.plans?.basic?.yearly && <Compare plans={overview.plans} basic={overview.plans.basic} proRate={overview.priceSet ? overview.rate : null} />}

      <Card className="p-5">
        <h2 className="text-base font-semibold text-foreground">What's included</h2>
        <p className="mt-1 text-sm text-foreground-muted">Pro has all of this. Basic has all of it except the last four.</p>
        <ul className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[...SUBSCRIPTION_FEATURES, ...BASIC_NOT_INCLUDED].map((feature) => (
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

      {(overview.priceSet || !!overview.plans?.basic?.yearly) && <HowItWorks overview={overview} />}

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
                  <Td>{p.kind === "students" ? "Rest of plan" : p.kind === "addon" ? (p.cycle === "monthly" ? "1 month" : "Rest of plan") : CYCLE_NAME[p.cycle]}</Td>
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
          <PlanNote free={freeOf(overview)} running={overview.running} plans={overview.upcoming} basicFrom={overview.basicPaid?.from} />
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

/** The Pro plan: the price for each student, everything it includes (with ticks), and the two ways to pay for it. */
function ProSection({ overview, pending, onChoose }: { overview: SubscriptionOverview; pending: string | null; onChoose: (cycle: BillingCycle) => void }) {
  const gst = overview.plans?.gstPercent ?? 0;
  const rate = overview.rate ?? 0;
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
            <Sparkles className="size-5" aria-hidden />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-foreground">Pro</h2>
              <Badge tone="success">Everything included</Badge>
            </div>
            <p className="text-sm text-foreground-muted">Every feature, and you pay only for your active students</p>
          </div>
        </div>
        <div className="sm:text-right">
          <p className="flex items-baseline gap-2 sm:justify-end">
            <span className="text-3xl font-extrabold text-foreground">{rupees(rate)}</span>
            <span className="text-sm font-semibold text-foreground-muted">per student, per month</span>
          </p>
          {gst > 0 && <p className="text-xs text-foreground-muted">+ {gst}% GST</p>}
        </div>
      </div>
      {overview.students > 0 && (
        <p className="mt-4 rounded-lg bg-background px-4 py-3 text-sm text-foreground">
          Your school has <span className="font-semibold">{studentsOf(overview.students)}</span>, so Pro is{" "}
          <span className="font-semibold">{studentsOf(overview.students)} × {rupees(rate)} = {rupees(overview.monthly ?? 0)} a month</span>
          {gst > 0 ? ` + ${gst}% GST` : ""}.
        </p>
      )}

      <h3 className="mt-6 text-sm font-semibold text-foreground">Choose how you pay for Pro</h3>
      <p className="mt-1 text-sm text-foreground-muted">It is the same Pro plan. Pay month by month, or pay for the whole year at once.</p>
      <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {(["monthly", "yearly"] as const).map((cycle) => (
          <Plan key={cycle} cycle={cycle} overview={overview} pending={pending} onChoose={() => onChoose(cycle)} />
        ))}
      </div>
    </Card>
  );
}

function Plan({ cycle, overview, pending, onChoose }: { cycle: BillingCycle; overview: SubscriptionOverview; pending: string | null; onChoose: () => void }) {
  // The plan of today is the current one; one paid for that has not started is marked with its first day.
  // The period of the Basic plan is not Pro's: its days are shown on the Basic card, not as a tag here.
  const isBasic = (p: { from: string }) => p.from === overview.basicPaid?.from;
  const running = overview.state === "paid" && overview.running?.cycle === cycle && !isBasic(overview.running);
  const coming = overview.upcoming.find((p) => p.cycle === cycle && !isBasic(p));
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
            {studentsOf(overview.students)} × {rupees(overview.rate ?? 0)}
            {cycle === "yearly" ? " × 12" : ""}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-foreground-muted">Covers</dt>
          <dd className="text-right font-semibold text-foreground">{period(overview.next[cycle])}</dd>
        </div>
      </dl>
      {quote && quote.gst > 0 && <GstLines quote={quote} gstPercent={overview.plans?.gstPercent ?? 0} />}
      <Button type="button" className="mt-5 w-full" variant={cycle === "yearly" ? "primary" : "outline"} onClick={onChoose} disabled={!overview.canPay || overview.students === 0} loading={pending === `pro-${cycle}`}>
        {verb} {cycle}
      </Button>
    </article>
  );
}

/** A round tick or cross: included or not. The words are for screen readers. */
function Mark({ on }: { on: boolean }) {
  const Icon = on ? Check : X;
  return (
    <span className={cn("mx-auto grid size-7 place-items-center rounded-full", on ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>
      <Icon className="size-4" strokeWidth={3} aria-hidden />
      <span className="sr-only">{on ? "Included" : "Not included"}</span>
    </span>
  );
}

/** A column's heading: the plan's name large, what it costs under it, and one line on who it is for. */
function PlanHead({ name, price, note, highlight }: { name: string; price: string; note: string; highlight?: boolean }) {
  return (
    <Th className={cn("min-w-[11rem] px-4 py-4 text-center align-top normal-case tracking-normal", highlight && "bg-primary-soft")}>
      <span className="block text-base font-bold text-foreground">{name}</span>
      <span className="mt-1 block text-sm font-semibold text-primary">{price}</span>
      <span className="mt-1 block text-xs font-normal text-foreground-muted">{note}</span>
    </Th>
  );
}

/** The plans side by side, in the app's own table (it scrolls sideways on a phone, the feature names stay in view): what each costs, and feature by feature what each has. */
function Compare({ plans, basic, proRate }: { plans: NonNullable<SubscriptionOverview["plans"]>; basic: NonNullable<NonNullable<SubscriptionOverview["plans"]>["basic"]>; proRate: number | null }) {
  const hasAddon = basic.yearlyWithAddon !== null;
  const cols = hasAddon ? 3 : 2;
  const facts: { label: string; pro: string; basic: string; addon: string }[] = [
    { label: "How it is paid", pro: "Monthly or yearly", basic: "Yearly", addon: "Basic: yearly. Add-on: monthly, or for the rest of the year" },
    { label: "Charged by", pro: "Active students", basic: "One price for the whole school", addon: "Basic: one price. Add-on: each active student" },
  ];
  const addonLine = basic.addonRate === null ? "" : `+ add-on ${rupees(basic.addonRate)} per student, per month`;
  const first = "sticky left-0 z-10 bg-surface px-4 py-3.5 text-left text-sm font-semibold text-foreground";

  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-foreground">Compare plans</h2>
      <p className="mt-1 text-sm text-foreground-muted">Basic keeps the school running. Photos, documents, WhatsApp and the bus map are the four things it leaves out; the add-on brings them back.</p>
      <div className="mt-4">
        <Table className="min-w-[44rem]">
          <Thead>
            <tr>
              <Th className="sticky left-0 z-10 bg-background px-4 py-4 normal-case tracking-normal">
                <span className="text-sm font-bold text-foreground">Plan</span>
              </Th>
              <PlanHead name="Pro" price={proRate === null ? "Price for each student" : `${rupees(proRate)} per student, per month`} note="Everything included" />
              <PlanHead name="Basic" price={`${rupees(basic.yearly?.base ?? 0)} a year`} note="Core school modules" />
              {hasAddon && <PlanHead name="Basic + add-on" price={`${rupees(basic.yearly?.base ?? 0)} a year`} note={addonLine} highlight />}
            </tr>
          </Thead>
          <tbody>
            {facts.map((row) => (
              <Tr key={row.label}>
                <Td className={first}>{row.label}</Td>
                <Td className="text-center">{row.pro}</Td>
                <Td className="text-center">{row.basic}</Td>
                {hasAddon && <Td className="bg-primary-soft/40 text-center">{row.addon}</Td>}
              </Tr>
            ))}
            <Tr className="bg-background hover:bg-background">
              <Td colSpan={cols + 1} className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-foreground-muted">
                What you get
              </Td>
            </Tr>
            <Tr>
              <Td className={first}>All school modules</Td>
              <Td><Mark on /></Td>
              <Td><Mark on /></Td>
              {hasAddon && <Td className="bg-primary-soft/40"><Mark on /></Td>}
            </Tr>
            {BASIC_NOT_INCLUDED.map((feature) => (
              <Tr key={feature.title}>
                <Td className={first}>{feature.title}</Td>
                <Td><Mark on /></Td>
                <Td><Mark on={false} /></Td>
                {hasAddon && <Td className="bg-primary-soft/40"><Mark on /></Td>}
              </Tr>
            ))}
          </tbody>
        </Table>
      </div>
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
          "Add-on: pay it with Basic for the whole year, or add it later month by month, or for the rest of the plan. All four features come on together. It is charged for each active student, each month.",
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

/** For a school on Basic: the four features, paid for month by month or for all the rest of the Basic plan at once. */
function AddonNow({ addon, gstPercent, students, pending, canPay, onChoose }: { addon: NonNullable<SubscriptionOverview["addonNow"]>; gstPercent: number; students: number; pending: string | null; canPay: boolean; onChoose: (cycle: BillingCycle) => void }) {
  const months = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;
  const options: { cycle: BillingCycle; title: string; note: string; from: string; to: string; count: number; quote: Quote }[] = [
    ...(addon.monthly ? [{ cycle: "monthly" as const, title: "Monthly", note: "Pay for one month at a time", from: addon.monthly.from, to: addon.monthly.to, count: 1, quote: addon.monthly.quote }] : []),
    { cycle: "yearly", title: addon.monthly ? "Rest of your Basic plan" : "Till the end of your Basic plan", note: "Pay once for all the months left", from: addon.from, to: addon.until, count: addon.months, quote: addon.quote },
  ];
  return (
    <Card className="border-primary p-6 ring-1 ring-primary">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
          <Sparkles className="size-5" aria-hidden />
        </span>
        <div>
          <h2 className="text-base font-bold text-foreground">Add the 4 missing features to your Basic plan</h2>
          <p className="text-sm text-foreground-muted">
            {rupees(addon.rate)} for each student, each month{gstPercent > 0 ? ` + ${gstPercent}% GST` : ""}. You have {studentsOf(students)}.
          </p>
        </div>
      </div>
      <p className="mt-4 text-sm font-semibold text-foreground">What the add-on switches on</p>
      <ul className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {BASIC_NOT_INCLUDED.map((feature) => (
          <li key={feature.title} className="flex gap-2.5">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-foreground">{feature.title}</p>
              <p className="text-xs text-foreground-muted">{feature.detail}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-foreground-muted">
        Your Basic plan {addon.startsLater ? `starts on ${formatDate(addon.from)} and` : "runs"} till {formatDate(addon.until)}.
        {addon.onTill ? ` The 4 features are on till ${formatDate(addon.onTill)}.` : ""} {addon.startsLater ? "The features come on from the day your Basic plan starts." : "The features start as soon as you pay."}
      </p>
      <div className={cn("mt-4 grid gap-4", options.length > 1 && "md:grid-cols-2")}>
        {options.map(({ cycle, title, note, from, to, count, quote }) => (
          <article key={cycle} className="flex flex-col rounded-[var(--radius-card)] border border-border p-5">
            <h3 className="text-base font-bold text-foreground">{title}</h3>
            <p className="text-sm text-foreground-muted">{note}</p>
            <p className="mt-3 text-3xl font-extrabold text-foreground">{rupees(quote.base)}</p>
            <p className="text-xs text-foreground-muted">
              {studentsOf(students)} × {rupees(addon.rate)} × {months(count)}
            </p>
            <p className="mt-2 text-sm text-foreground">
              Covers <span className="font-semibold">{formatDate(from)} to {formatDate(to)}</span>
            </p>
            {quote.gst > 0 && <GstLines quote={quote} gstPercent={gstPercent} />}
            <Button type="button" className="mt-4 w-full" variant={cycle === "yearly" ? "primary" : "outline"} onClick={() => onChoose(cycle)} disabled={!canPay} loading={pending === `addon-${cycle}`}>
              Add for {rupees(quote.total)}
            </Button>
          </article>
        ))}
      </div>
    </Card>
  );
}

const monthsOf = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;

/**
 * Who was added since the last payment that counted the students, and on what day (docs/subscription.md > New students). Monthly: they are in
 * the next monthly payment. Yearly: counted on the plan's 15th day, then billed (the "New students to pay for" card) with 15 days to pay.
 */
function NewStudents({ info, owed }: { info: NewStudentsInfo; owed: boolean }) {
  const more = info.total - info.students.length;
  const note =
    info.cycle === "monthly"
      ? info.next
        ? `Their billing is due in your next monthly payment on ${formatDate(info.next.on)}: ${studentsOf(info.next.students)}, ${rupees(info.next.quote.total)}${info.next.quote.gst > 0 ? " with GST" : ""}. Nothing to pay now.`
        : "Their billing is due in your next monthly payment. Nothing to pay now."
      : info.billOn
        ? `Your yearly plan counts new students on ${formatDate(info.billOn)} (its 15th day). Then you have 15 days to pay for them.`
        : owed
          ? "They are billed in the card below: pay within 15 days."
          : "Your yearly plan already covers them (students who left make room).";
  return (
    <Card className="border-primary p-6 ring-1 ring-primary">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
          <UserPlus className="size-5" aria-hidden />
        </span>
        <div>
          <h2 className="text-base font-bold text-foreground">New students since your last payment</h2>
          <p className="text-sm text-foreground-muted">
            {studentsOf(info.total)} added since {formatDate(info.since)}.
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm text-foreground">{note}</p>
      <div className="mt-4 max-h-72 overflow-y-auto">
        <Table>
          <Thead>
            <tr>
              <Th>Student</Th>
              <Th>Admission no.</Th>
              <Th>Added on</Th>
            </tr>
          </Thead>
          <tbody>
            {info.students.map((s) => (
              <Tr key={s.id}>
                <Td className="font-semibold">{s.name}</Td>
                <Td>{s.admissionNumber}</Td>
                <Td>{formatDate(s.addedOn)}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </div>
      {more > 0 && <p className="mt-2 text-xs text-foreground-muted">and {more} more</p>}
    </Card>
  );
}

/**
 * Students added after a yearly plan was paid (docs/subscription.md > New students on a yearly plan): each yearly payment's new students at its
 * rate for its months left, to be paid within 15 days. Past that it says so in red; nothing is switched off.
 */
function ExtraStudents({ due, students, gstPercent, pending, canPay, onPay }: { due: ExtraStudentsDue; students: number; gstPercent: number; pending: string | null; canPay: boolean; onPay: () => void }) {
  return (
    <Card className={cn("p-6 ring-1", due.overdue ? "border-danger ring-danger" : "border-warning ring-warning")}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={cn("grid size-10 place-items-center rounded-lg", due.overdue ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>
            <UserPlus className="size-5" aria-hidden />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-foreground">New students to pay for</h2>
              <Badge tone={due.overdue ? "danger" : "warning"}>{due.overdue ? "Overdue" : `Pay by ${formatDate(due.payBy)}`}</Badge>
            </div>
            <p className="text-sm text-foreground-muted">
              {studentsOf(due.students)} {due.students === 1 ? "was" : "were"} added after your yearly plan was paid. You have {studentsOf(students)} now.
            </p>
          </div>
        </div>
        <p className="text-3xl font-extrabold text-foreground">{rupees(due.quote.total)}</p>
      </div>
      <dl className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
        {due.lines.map((line) => (
          <div key={line.payment} className="flex flex-wrap justify-between gap-3">
            <dt className="text-foreground-muted">
              {line.kind === "addon" ? "The 4 features" : line.tier === "basic" ? "Basic with the 4 features" : "Pro yearly"}, paid for {studentsOf(line.paidFor)}: {studentsOf(line.students)} × {rupees(line.rate)} × {monthsOf(line.months)} ({formatDate(line.from)} to {formatDate(line.to)})
            </dt>
            <dd className="font-semibold text-foreground">{rupees(line.base)}</dd>
          </div>
        ))}
      </dl>
      {due.quote.gst > 0 && <GstLines quote={due.quote} gstPercent={gstPercent} />}
      <p className="mt-3 text-sm text-foreground-muted">
        {due.overdue
          ? `This was due on ${formatDate(due.payBy)}. Please pay now.`
          : `A monthly plan counts new students in its next payment; a yearly one is paid for them now, at the monthly rate for the months left. Pay within 15 days, by ${formatDate(due.payBy)}.`}
      </p>
      <Button type="button" className="mt-4 w-full sm:w-auto" onClick={onPay} disabled={!canPay} loading={pending === "extra"}>
        Pay {rupees(due.quote.total)}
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

/** Basic is paid for: it is not sold again while it lasts, so this says what the school has, and that the add-on is the only thing left to add. */
function BasicPaid({ paid }: { paid: NonNullable<SubscriptionOverview["basicPaid"]> }) {
  return (
    <Card className="border-2 border-success bg-success-soft/40 p-6 ring-4 ring-success/15">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-success text-white">
          <BadgeCheck className="size-5" aria-hidden />
        </span>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-foreground">Basic</h2>
            <Badge tone="success">Your plan</Badge>
          </div>
          <p className="text-sm text-foreground-muted">
            {formatDate(paid.from)} to {formatDate(paid.to)}
          </p>
        </div>
      </div>
      <p className="mt-4 text-sm text-foreground">You have paid for the Basic plan, so it cannot be paid again while it lasts.</p>
      <ul className="mt-4 space-y-3">
        {BASIC_NOT_INCLUDED.map((feature) => (
          <li key={feature.title} className="flex gap-2.5">
            {paid.addonTill ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />}
            <div>
              <p className="text-sm font-semibold text-foreground">{feature.title}</p>
              <p className="text-xs text-foreground-muted">{feature.detail}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-foreground-muted">
        {paid.addonTaken
          ? "All 4 features are added to your Basic plan."
          : paid.addonTill
            ? `The 4 features are on till ${formatDate(paid.addonTill)}. You can add more months in the box below.`
            : "You can add these 4 features to your Basic plan, month by month or for the rest of the plan. See the box below."}
      </p>
      <Button type="button" className="mt-4 w-full" disabled aria-label="Basic is paid">
        <Check className="size-4" aria-hidden /> Paid
      </Button>
    </Card>
  );
}

/** The flat yearly plan: what it leaves out, and the add-on (one price for all of it) that switches those features on. */
function BasicPlan({
  basic,
  gstPercent,
  students,
  pending,
  canPay,
  onChoose,
}: {
  basic: NonNullable<NonNullable<SubscriptionOverview["plans"]>["basic"]>;
  gstPercent: number;
  students: number;
  pending: string | null;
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
            <p className="text-sm text-foreground-muted">The same price for the whole school, however many students you have</p>
          </div>
        </div>
        <p className="flex items-baseline gap-2">
          <span className="text-3xl font-extrabold text-foreground">{rupees(quote.base)}</span>
          <span className="text-sm font-semibold text-foreground-muted">per year</span>
        </p>
      </div>
      {gstPercent > 0 && <p className="mt-1 text-right text-xs text-foreground-muted">+ {gstPercent}% GST</p>}

      <div className="mt-5 grid gap-6">
        <div>
          <p className="text-sm font-semibold text-foreground">All school modules like Pro, but these 4 are not included</p>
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
                <span className="block text-sm font-semibold text-foreground">Add the 4 missing features</span>
                <span className="block text-xs text-foreground-muted">Switches on photo upload, document upload, WhatsApp messages and the bus tracking map, for the whole year. (You can also add it later, month by month.)</span>
                <span className="block text-xs text-foreground-muted">
                  {rupees(basic.addonRate ?? 0)} for each student, each month: {studentsOf(students)} × {rupees(basic.addonRate ?? 0)} × 12 = {rupees(basic.yearlyWithAddon ? basic.yearlyWithAddon.base - basic.yearly!.base : 0)} a year
                </span>
              </span>
            </label>
          )}
          {quote.gst > 0 && <GstLines quote={quote} gstPercent={gstPercent} />}
          <Button type="button" className="w-full" onClick={() => onChoose(addon)} disabled={!canPay || (addon && students === 0)} loading={pending === "basic"}>
            Subscribe Basic{addon ? " + the 4 features" : ""}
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
  const { push } = useToast();
  // What Razorpay gave after the money was taken. Kept, so that if the server cannot be reached the school only asks the server again,
  // and never opens a payment window for an order that is already paid.
  const [taken, setTaken] = useState<{ razorpayPaymentId: string; razorpaySignature: string } | null>(null);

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
        (err) => setFailed(`${getApiError(err)?.message ?? "The payment did not go through."}${taken ? " Your money has been taken. Press \"Check my payment\"; it is also counted by itself within a few minutes." : ""}`)
      );

  const pay = () => {
    setFailed(null);
    if (taken) return void settle(taken);
    if (!order.razorpay) return void settle({});
    // Our dialog steps aside while Razorpay's window is open: a modal blocks every click outside itself, and Razorpay's window is outside it.
    setPaying(true);
    payWithRazorpay(order.razorpay, order.kind === "students" ? "EduCentrex new students" : `EduCentrex ${tierName(order)} ${order.cycle} subscription`, (message) => push("error", message)).then(
      (result) => {
        setPaying(false);
        if (!result) return undefined;
        const proof = { razorpayPaymentId: result.razorpay_payment_id, razorpaySignature: result.razorpay_signature };
        setTaken(proof);
        return settle(proof);
      },
      (err: unknown) => {
        setPaying(false);
        setFailed(err instanceof Error ? err.message : "The payment did not go through.");
      }
    );
  };
  const busy = confirming.isLoading || paying;
  if (paying) return null;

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
            {taken ? "Check my payment" : `Pay ${rupees(order.amount)}`}
          </Button>
        </>
      }
    >
      {order.kind === "students" ? (
        <div className="space-y-1 text-sm text-foreground">
          <p>The students added after your yearly plan was paid, for the months left:</p>
          {(order.extraFor ?? []).map((line) => (
            <p key={`${line.from}-${line.to}`} className="font-semibold">
              {studentsOf(line.students)} × {rupees(line.rate)} × {monthsOf(line.months)} ({formatDate(line.from)} to {formatDate(line.to)})
            </p>
          ))}
        </div>
      ) : order.kind === "addon" ? (
        <p className="text-sm text-foreground">
          The 4 features for your Basic plan{order.cycle === "monthly" ? ", one month" : ", the rest of the plan"}: {studentsOf(order.students)} × {rupees(order.rate)} a month. Covers{" "}
          {order.from ? `${formatDate(order.from)} to ` : "till "}
          {order.to ? formatDate(order.to) : ""}.
        </p>
      ) : order.tier === "basic" ? (
        <p className="text-sm text-foreground">
          {tierName(order)}, yearly{order.addon ? `: ${studentsOf(order.students)} on the add-on` : ""}
        </p>
      ) : (
        <p className="text-sm text-foreground">
          {CYCLE_NAME[order.cycle]}: {studentsOf(order.students)} × {rupees(order.rate)}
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
      {order.kind === "addon" || order.kind === "students" ? null : overview.state === "due" ? (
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
  const later = (payment.kind ?? "plan") === "plan" && from && to && (overview.state === "free" || (overview.running && overview.running.from !== from));

  return (
    <AppModal title="Subscription done" icon={BadgeCheck} size="sm" onClose={onClose} footer={<Button type="button" onClick={onClose}>OK</Button>}>
      <p className="text-sm font-semibold text-foreground">
        Paid {rupees(payment.amount)}
        {payment.number ? ` (receipt ${payment.number})` : ""}
      </p>
      {payment.kind === "students" ? (
        <p className="text-sm text-foreground-muted">
          {studentsOf(payment.students)} added to your yearly plan{payment.to ? `, till ${formatDate(payment.to)}` : ""}. Nothing more is due for them.
        </p>
      ) : payment.kind === "addon" ? (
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
