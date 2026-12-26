import { useState } from "react";
import { CalendarClock, CalendarDays, IndianRupee, Percent, Plus, Sparkles, Trash2 } from "lucide-react";
import { ChangeDialog } from "../../components/subscription/ChangeDialog";
import { AppModal, ModalError } from "../../components/ui/AppModal";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DateBox } from "../../components/ui/DateBox";
import { Field } from "../../components/ui/Field";
import { Input } from "../../components/ui/Input";
import { PageHeader } from "../../components/ui/PageHeader";
import { Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, Table, Td, Th, Thead, Tr } from "../../components/ui/Table";
import { useGetOffersQuery, useGetPaymentsQuery, useGetPricingQuery, useGetSchoolPlansQuery, useSaveOffersMutation, useSavePricingMutation, useSetFreeTillMutation } from "../../redux/api/subscriptionApi";
import type { Offers, PaymentRow, PaymentsOverview, PriceSlab, Pricing, SchoolPlanRow, SchoolStanding } from "../../types";
import { rupees } from "../../utils/fees";
import { formatDate } from "../../utils/helpers";
import { rowsOf, slabName, tierName, slabProblems, slabsOf, startOf, type SlabRow } from "../../utils/subscription";

const STATE = { free: { tone: "info", label: "Free" }, paid: { tone: "success", label: "Paid" }, due: { tone: "danger", label: "Overdue" } } as const;
const months = (count: number) => `${count} ${count === 1 ? "month" : "months"}`;

/**
 * The super admin's Plan page (docs/subscription.md): the price per student by slabs, and where each school stands. Nothing changes in place:
 * every change is made in a window and asked about once more (components/subscription/ChangeDialog.tsx).
 */
export default function PlansPage() {
  const pricing = useGetPricingQuery();
  const offers = useGetOffersQuery();
  const money = useGetPaymentsQuery();
  return (
    <div className="space-y-6">
      <PageHeader title="Plan" />
      {pricing.isError && <ModalError message="Could not load the price." />}
      {!pricing.data && !pricing.isError && <Skeleton className="h-48 w-full" />}
      {pricing.data && <PriceCards saved={pricing.data.data} />}
      {offers.data && <OfferCard saved={offers.data.data} />}
      {money.data && <Money overview={money.data.data} />}
      <Schools standings={money.data?.data.schools} />
      {money.data && <Payments payments={money.data.data.payments} />}
    </div>
  );
}

type Editing = "price" | "discount" | "freeMonths" | null;

function PriceCards({ saved }: { saved: Pricing }) {
  const [editing, setEditing] = useState<Editing>(null);
  const close = () => setEditing(null);

  return (
    <>
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-foreground">Price per student, per month</h2>
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing("price")}>
            Change price
          </Button>
        </div>
        {saved.slabs.length === 0 ? (
          <p className="mt-3 text-sm text-foreground-muted">Price not set</p>
        ) : (
          <SlabList slabs={saved.slabs} className="mt-3 max-w-md" />
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Setting label="Yearly discount" value={`${saved.yearlyDiscountPercent}%`} action="Change yearly discount" onChange={() => setEditing("discount")} />
        <Setting label="Free months for new schools" value={months(saved.freeMonths)} action="Change free months" onChange={() => setEditing("freeMonths")} />
      </div>

      {editing === "price" && <PriceDialog saved={saved} onClose={close} />}
      {editing === "discount" && (
        <NumberDialog
          saved={saved}
          field="yearlyDiscountPercent"
          title="Yearly discount"
          label="Yearly discount (%)"
          icon={Percent}
          question="Change the yearly discount?"
          show={(n) => `${n}%`}
          max={90}
          tooHigh="Up to 90%"
          note="Applies to yearly payments made from now on."
          onClose={close}
        />
      )}
      {editing === "freeMonths" && (
        <NumberDialog
          saved={saved}
          field="freeMonths"
          title="Free months"
          label="Free months for new schools"
          icon={CalendarDays}
          question="Change the free months?"
          show={months}
          max={24}
          tooHigh="Up to 24 months"
          note="For schools approved from now on. Schools already started keep their free time."
          onClose={close}
        />
      )}
    </>
  );
}

const priceOrOff = (value: number | null, suffix = "") => (value === null ? "Not offered" : `${rupees(value)}${suffix}`);

/** The Basic plan (a flat price a year, uploads, WhatsApp and bus tracking off), the add-on that switches those on, and the GST on every price. */
function OfferCard({ saved }: { saved: Offers }) {
  const [editing, setEditing] = useState(false);
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-foreground">Basic plan, add-on and GST</h2>
        <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
          Change Basic plan
        </Button>
      </div>
      <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-foreground-muted">Basic, per year</dt>
          <dd className="mt-1 text-xl font-bold text-foreground">{priceOrOff(saved.basicYearly)}</dd>
        </div>
        <div>
          <dt className="text-foreground-muted">Add-on, per student, per month</dt>
          <dd className="mt-1 text-xl font-bold text-foreground">{priceOrOff(saved.addonRate)}</dd>
        </div>
        <div>
          <dt className="text-foreground-muted">GST on top</dt>
          <dd className="mt-1 text-xl font-bold text-foreground">{saved.gstPercent}%</dd>
        </div>
      </dl>
      {editing && <OfferDialog saved={saved} onClose={() => setEditing(false)} />}
    </Card>
  );
}

function OfferDialog({ saved, onClose }: { saved: Offers; onClose: () => void }) {
  const [basic, setBasic] = useState(saved.basicYearly === null ? "" : String(saved.basicYearly));
  const [addon, setAddon] = useState(saved.addonRate === null ? "" : String(saved.addonRate));
  const [gst, setGst] = useState(String(saved.gstPercent));
  const [save] = useSaveOffersMutation();
  // An empty box means "not offered".
  const next: Offers = { basicYearly: basic === "" ? null : Number(basic), addonRate: addon === "" ? null : Number(addon), gstPercent: gst === "" ? 0 : Number(gst) };
  const show = (o: Offers) => (
    <ul className="space-y-1 text-sm">
      <li>Basic: {priceOrOff(o.basicYearly, " a year")}</li>
      <li>Add-on: {priceOrOff(o.addonRate, " per student, per month")}</li>
      <li>GST: {o.gstPercent}%</li>
    </ul>
  );

  return (
    <ChangeDialog
      title="Basic plan, add-on and GST"
      icon={Sparkles}
      question="Change the Basic plan?"
      changed={JSON.stringify(next) !== JSON.stringify(saved)}
      check={() => {
        const bad = (box: string, value: number | null) => box !== "" && (value === null || !Number.isFinite(value) || value <= 0);
        return [
          ...(bad(basic, next.basicYearly) ? ["Basic plan: enter a price like 20000, or leave it empty to stop offering it"] : []),
          ...(bad(addon, next.addonRate) ? ["Add-on: enter a price like 5, or leave it empty to stop offering it"] : []),
          ...(!Number.isFinite(next.gstPercent) ? ["GST: enter a number like 18"] : next.gstPercent > 50 ? ["GST up to 50%"] : []),
        ];
      }}
      now={show(saved)}
      next={show(next)}
      note="Applies to payments made from now on. Leave a price empty to stop offering it."
      save={() => save(next).unwrap()}
      done="Basic plan saved"
      onClose={onClose}
    >
      <Field id="basic-yearly" label="Basic plan, per year (₹)" quiet>
        <Input id="basic-yearly" inputMode="decimal" value={basic} onChange={(e) => setBasic(e.target.value.replace(/[^\d.]/g, ""))} />
      </Field>
      <Field id="addon-rate" label="Add-on, per student, per month (₹)" quiet>
        <Input id="addon-rate" inputMode="decimal" value={addon} onChange={(e) => setAddon(e.target.value.replace(/[^\d.]/g, ""))} />
      </Field>
      <Field id="gst-percent" label="GST (%)" quiet>
        <Input id="gst-percent" inputMode="decimal" value={gst} onChange={(e) => setGst(e.target.value.replace(/[^\d.]/g, ""))} />
      </Field>
    </ChangeDialog>
  );
}

function SlabList({ slabs, className }: { slabs: PriceSlab[]; className?: string }) {
  return (
    <ul className={className}>
      {slabs.map((slab, i) => (
        <li key={i} className="flex justify-between gap-4 border-t border-border py-2 text-sm first:border-t-0">
          <span className="text-foreground-muted">{slabName(slabs, i)}</span>
          <span className="font-semibold text-foreground">{rupees(slab.rate)}</span>
        </li>
      ))}
    </ul>
  );
}

function Setting({ label, value, action, onChange }: { label: string; value: string; action: string; onChange: () => void }) {
  return (
    <Card className="flex items-center justify-between gap-3 p-5">
      <div>
        <p className="text-sm text-foreground-muted">{label}</p>
        <p className="mt-1 text-2xl font-bold text-foreground">{value}</p>
      </div>
      <Button type="button" variant="outline" size="sm" aria-label={action} onClick={onChange}>
        Change
      </Button>
    </Card>
  );
}

/** A slab as far as it is filled in, for "remove this one?": its students and price, or just its number while a box is empty. */
function describe(slabs: PriceSlab[], index: number): string {
  const slab = slabs[index];
  const filled = startOf(slabs, index) !== null && (index === slabs.length - 1 || slab.upTo !== null) && slab.rate > 0;
  return filled ? `${slabName(slabs, index)}: ${rupees(slab.rate)}` : `Slab ${index + 1}`;
}

function PriceDialog({ saved, onClose }: { saved: Pricing; onClose: () => void }) {
  const [rows, setRows] = useState<SlabRow[]>(() => rowsOf(saved.slabs));
  const [save] = useSavePricingMutation();
  /** The slab whose bin was pressed: it goes only after "Yes, remove". */
  const [removing, setRemoving] = useState<number | null>(null);
  const slabs = slabsOf(rows);
  const change = (index: number, key: keyof SlabRow, value: string) => setRows((all) => all.map((row, i) => (i === index ? { ...row, [key]: value } : row)));

  return (
    <ChangeDialog
      title="Price per student, per month"
      icon={IndianRupee}
      size="md"
      question="Change the price?"
      changed={JSON.stringify(rows) !== JSON.stringify(rowsOf(saved.slabs))}
      check={() => slabProblems(slabs)}
      now={saved.slabs.length === 0 ? "Price not set" : <SlabList slabs={saved.slabs} />}
      next={<SlabList slabs={slabs} />}
      note="Every school's price changes from its next payment."
      save={() => save({ ...saved, slabs }).unwrap()}
      done="Price saved"
      onClose={onClose}
    >
      <div className="space-y-2">
        {rows.map((row, i) => (
          <div key={i} className="flex items-center gap-2 text-sm text-foreground">
            <span className="w-20 shrink-0 text-foreground-muted">
              From <span className="font-semibold text-foreground">{startOf(slabs, i) ?? "-"}</span>
            </span>
            <div className="min-w-0 flex-1">
              {i === rows.length - 1 ? (
                <span className="text-foreground-muted">and above</span>
              ) : (
                <Input inputMode="numeric" placeholder="Up to students" aria-label={`Slab ${i + 1} up to`} value={row.upTo} onChange={(e) => change(i, "upTo", e.target.value.replace(/\D/g, ""))} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <Input inputMode="decimal" placeholder="₹ per student" aria-label={`Slab ${i + 1} price per student`} value={row.rate} onChange={(e) => change(i, "rate", e.target.value.replace(/[^\d.]/g, ""))} />
            </div>
            <Button type="button" variant="ghost" size="sm" aria-label={`Remove slab ${i + 1}`} disabled={rows.length === 1} onClick={() => setRemoving(i)}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setRows((all) => [...all, { upTo: "", rate: "" }])}>
        <Plus className="size-4" aria-hidden />
        Add slab
      </Button>
      {removing !== null && (
        <AppModal
          title="Remove slab"
          icon={Trash2}
          tone="danger"
          size="sm"
          onClose={() => setRemoving(null)}
          footer={
            <>
              <Button type="button" variant="outline" onClick={() => setRemoving(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  setRows((all) => all.filter((_, at) => at !== removing));
                  setRemoving(null);
                }}
              >
                Yes, remove
              </Button>
            </>
          }
        >
          <p className="text-sm text-foreground">Are you sure you want to remove this slab?</p>
          <p className="text-sm font-semibold text-foreground">{describe(slabs, removing)}</p>
        </AppModal>
      )}
    </ChangeDialog>
  );
}

/** One whole number of the price list: the yearly discount, or the free months. */
function NumberDialog({
  saved,
  field,
  title,
  label,
  icon,
  question,
  show,
  max,
  tooHigh,
  note,
  onClose,
}: {
  saved: Pricing;
  field: "yearlyDiscountPercent" | "freeMonths";
  title: string;
  label: string;
  icon: typeof Percent;
  question: string;
  show: (value: number) => string;
  max: number;
  tooHigh: string;
  note: string;
  onClose: () => void;
}) {
  const [value, setValue] = useState(String(saved[field]));
  const [save] = useSavePricingMutation();

  return (
    <ChangeDialog
      title={title}
      icon={icon}
      question={question}
      changed={value !== "" && Number(value) !== saved[field]}
      check={() => (Number(value) > max ? [tooHigh] : [])}
      now={show(saved[field])}
      next={show(Number(value))}
      note={note}
      save={() => save({ ...saved, [field]: Number(value) }).unwrap()}
      done={`${title} saved`}
      onClose={onClose}
    >
      <Field id={field} label={label} quiet>
        <Input id={field} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} />
      </Field>
    </ChangeDialog>
  );
}

/** "04 Mar 2027 (6 days left)", or how long ago it ended. */
function renews(s?: SchoolStanding): string {
  if (!s) return "-";
  const when = formatDate(s.renewsOn);
  if (s.daysLeft < 0) return `${when} (ended ${-s.daysLeft} ${s.daysLeft === -1 ? "day" : "days"} ago)`;
  return `${when} (${s.daysLeft} ${s.daysLeft === 1 ? "day" : "days"} left)`;
}

const cycleName = { monthly: "Monthly", yearly: "Yearly" } as const;
const planOf = (s: { tier: SchoolStanding["tier"]; addon: boolean; cycle: SchoolStanding["cycle"] }) => (s.tier && s.cycle ? `${tierName(s)}, ${cycleName[s.cycle].toLowerCase()}` : "-");

/** What the platform has collected: in all, and this month. */
function Money({ overview }: { overview: PaymentsOverview }) {
  const { totals } = overview;
  const cards = [
    { label: "Collected, all time", value: rupees(totals.collected), note: `${totals.payments} ${totals.payments === 1 ? "payment" : "payments"}` },
    { label: "Collected this month", value: rupees(totals.thisMonth), note: `${totals.thisMonthCount} ${totals.thisMonthCount === 1 ? "payment" : "payments"}` },
    { label: "GST in it", value: rupees(totals.gst), note: "Included in the amounts above" },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {cards.map((card) => (
        <Card key={card.label} className="p-5">
          <p className="text-sm text-foreground-muted">{card.label}</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{card.value}</p>
          <p className="mt-1 text-xs text-foreground-muted">{card.note}</p>
        </Card>
      ))}
    </div>
  );
}

/** Every payment, newest first: which school, which plan, the add-on, the GST, when it was paid and the days it covers. */
function Payments({ payments }: { payments: PaymentRow[] }) {
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold text-foreground">Payments</h2>
      {payments.length === 0 ? (
        <Card>
          <EmptyState title="No payment yet" />
        </Card>
      ) : (
        <Table>
          <Thead>
            <tr>
              <Th>Paid on</Th>
              <Th>School</Th>
              <Th>Plan</Th>
              <Th>Add-on</Th>
              <Th>Students</Th>
              <Th>Price</Th>
              <Th>GST</Th>
              <Th>Total</Th>
              <Th>Covers</Th>
              <Th>Receipt</Th>
              <Th>Paid by</Th>
            </tr>
          </Thead>
          <tbody>
            {payments.map((p) => (
              <Tr key={p.id}>
                <Td>{p.paidOn ? formatDate(p.paidOn) : "-"}</Td>
                <Td className="font-semibold">{p.school}</Td>
                <Td>
                  {p.kind === "students" ? "New students, yearly plan" : p.kind === "addon" ? "Add-on only, rest of the year" : `${p.tier === "basic" ? "Basic" : "Pro"}, ${cycleName[p.cycle].toLowerCase()}`}
                </Td>
                <Td>{p.addon ? <Badge tone="success">Yes</Badge> : "No"}</Td>
                <Td>{p.students}</Td>
                <Td>{rupees(p.base ?? p.amount)}</Td>
                <Td>{p.gst ? `${rupees(p.gst)} (${p.gstPercent}%)` : "-"}</Td>
                <Td className="font-semibold">{rupees(p.amount)}</Td>
                <Td>{p.from && p.to ? `${formatDate(p.from)} to ${formatDate(p.to)}` : "-"}</Td>
                <Td>{p.number}</Td>
                <Td>{p.gateway === "razorpay" ? <span title={p.gatewayPaymentId ?? ""}>Razorpay{p.gatewayPaymentId ? ` ${p.gatewayPaymentId}` : ""}</span> : "Test"}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </section>
  );
}

/** Students added after a yearly plan and not paid for: before the last day a warning, after it "overdue" (only shown, nothing is switched off). */
function ExtraBadge({ extra }: { extra?: SchoolStanding["extraStudents"] }) {
  if (!extra) return null;
  const label = `${extra.students} new ${extra.students === 1 ? "student" : "students"} unpaid`;
  return (
    <Badge tone={extra.overdue ? "danger" : "warning"}>
      <span title={`${rupees(extra.amount)}, ${extra.overdue ? "was due on" : "to pay by"} ${formatDate(extra.payBy)}`}>{extra.overdue ? `${label}, overdue` : label}</span>
    </Badge>
  );
}

function Schools({ standings }: { standings?: SchoolStanding[] }) {
  const { data, isError } = useGetSchoolPlansQuery();
  const standing = new Map((standings ?? []).map((s) => [s.id, s]));
  const [editing, setEditing] = useState<SchoolPlanRow | null>(null);
  const schools = data?.data.items;

  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold text-foreground">Schools</h2>
      {isError && <ModalError message="Could not load the schools." />}
      {!schools && !isError && <Skeleton className="h-24 w-full" />}
      {schools?.length === 0 && (
        <Card>
          <EmptyState title="No approved school yet" />
        </Card>
      )}
      {schools && schools.length > 0 && (
        <Table>
          <Thead>
            <tr>
              <Th>School</Th>
              <Th>Students</Th>
              <Th>Per month</Th>
              <Th>Status</Th>
              {standings && <Th>Plan</Th>}
              {standings && <Th>Add-on</Th>}
              <Th>Free till</Th>
              <Th>Paid till</Th>
              {standings && <Th>Renews on</Th>}
              <Th />
            </tr>
          </Thead>
          <tbody>
            {schools.map((school) => (
              <Tr key={school.id}>
                <Td className="font-semibold">{school.name}</Td>
                <Td>{school.students}</Td>
                <Td>{school.monthly === null ? "-" : rupees(school.monthly)}</Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    <Badge tone={STATE[school.state].tone}>{STATE[school.state].label}</Badge>
                    <ExtraBadge extra={standing.get(school.id)?.extraStudents} />
                  </div>
                </Td>
                {standings && <Td>{planOf(standing.get(school.id) ?? { tier: null, addon: false, cycle: null })}</Td>}
                {standings && <Td>{standing.get(school.id)?.tier === "basic" ? (standing.get(school.id)?.addon ? <Badge tone="success">Yes</Badge> : "No") : "-"}</Td>}
                <Td>{formatDate(school.freeTill)}</Td>
                <Td>{school.paidTill ? formatDate(school.paidTill) : "-"}</Td>
                {standings && <Td>{renews(standing.get(school.id))}</Td>}
                <Td className="text-right">
                  <Button type="button" variant="outline" size="sm" aria-label={`Change free time of ${school.name}`} onClick={() => setEditing(school)}>
                    Change free time
                  </Button>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      {editing && <FreeTimeDialog school={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function FreeTimeDialog({ school, onClose }: { school: SchoolPlanRow; onClose: () => void }) {
  const [freeTill, setDay] = useState(school.freeTill);
  const [save] = useSetFreeTillMutation();

  return (
    <ChangeDialog
      title={`Free time: ${school.name}`}
      icon={CalendarClock}
      question={`Change the free time of ${school.name}?`}
      changed={freeTill !== "" && freeTill !== school.freeTill}
      check={() => []}
      now={formatDate(school.freeTill)}
      next={freeTill ? formatDate(freeTill) : "-"}
      note="The school sees the new date at once."
      save={() => save({ id: school.id, freeTill }).unwrap()}
      done="Free time changed"
      onClose={onClose}
    >
      <Field id="free-till" label="Free till" quiet>
        <DateBox id="free-till" label="Free till" value={freeTill} onChange={setDay} clearable={false} />
      </Field>
    </ChangeDialog>
  );
}
