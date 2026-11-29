import { useCallback, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Bell, CalendarX2, ChevronLeft, ChevronRight, Copy, Download, FileText, LayoutList, RotateCcw, School } from "lucide-react";
import { ConfirmModal } from "../../components/classes/ConfirmModal";
import { PrintPortal } from "../../components/documents/PrintPortal";
import { CopyFeesDialog } from "../../components/fees/CopyFeesDialog";
import { FeeItemDialog } from "../../components/fees/FeeItemDialog";
import { AddButton, Empty, FeePart, FeeRows, PaidPart, type FeeAction } from "../../components/fees/FeeParts";
import { FeePrint } from "../../components/fees/FeePrint";
import { FeeSummary } from "../../components/fees/FeeSummary";
import { FullPayDialog } from "../../components/fees/FullPayDialog";
import { PlanDialog } from "../../components/fees/PlanDialog";
import { ReminderDialog } from "../../components/fees/ReminderDialog";
import { RemoveFeeDialog } from "../../components/fees/RemoveFeeDialog";
import { SectionsDialog } from "../../components/fees/SectionsDialog";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageBackNav } from "../../components/ui/PageBackNav";
import { PageTabs, type PageTab } from "../../components/ui/PageTabs";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { TabPanel } from "../../components/ui/TabPanel";
import { useToast } from "../../components/ui/toast-context";
import { PLAN_TYPES } from "../../constants/fees";
import { useCan } from "../../hooks/useCan";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useYearView } from "../../hooks/useYearView";
import { useGetFeeStructureQuery, useRemoveFullPayMutation } from "../../redux/api/feesApi";
import type { ClassFees, FeeGroup, FeeSection, StudentType } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { amountFor, countWords, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";

type FeeType = "all" | FeeGroup;
const FEE_TYPES: { value: FeeType; label: string }[] = [
  { value: "all", label: "All fee types" },
  { value: "yearly", label: "Yearly fee" },
  { value: "separate", label: "Separate fees" },
  { value: "admission", label: "At admission" },
];
type Dialog = FeeAction | { kind: "reminder" } | { kind: "sections" } | { kind: "copy"; fromId?: string; toIds?: string[] };

/** The line under a section's name, by how its fees are paid. */
const HINTS: Record<FeeSection["kind"], string> = {
  yearly: "The amount for the whole year",
  plan: "Instalments and their due dates",
  separate: "Each with its own due date",
  admission: "Paid once, at admission",
};

const TH = "whitespace-nowrap px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-foreground-muted";
const TABS: PageTab<StudentType>[] = [
  { id: "new", label: "New student" },
  { id: "old", label: "Old student" },
];
const sumOf = (c: ClassFees, group: FeeGroup, who: StudentType) => c.items.filter((i) => i.group === group && !i.optional).reduce((s, i) => s + amountFor(i, who), 0);

/** Every class in one table, in the money of the open tab's students: its yearly fee, how it is paid, the other fees and the total. */
function EveryClass({ classes, type, who, open }: { classes: ClassFees[]; type: FeeType; who: StudentType; open: (id: string) => void }) {
  const shows = (g: FeeGroup) => type === "all" || type === g;
  return (
    <Card className="overflow-x-auto">
      <table aria-label="Fees of every class" className="w-full min-w-[44rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-background">
            <th scope="col" className={TH}>Class</th>
            {shows("yearly") && <th scope="col" className={cn(TH, "text-right")}>Yearly fee</th>}
            {shows("yearly") && <th scope="col" className={TH}>How it is paid</th>}
            {shows("separate") && <th scope="col" className={cn(TH, "text-right")}>Separate fees</th>}
            {shows("admission") && <th scope="col" className={cn(TH, "text-right")}>At admission</th>}
            <th scope="col" className={cn(TH, "text-right")}>Total</th>
            <th scope="col" className="w-28"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-muted">
          {classes.map((c) => {
            const set = c.items.length > 0;
            const money = (n: number) => (set ? rupees(n) : "-");
            return (
              <tr key={c.id} className="hover:bg-surface-muted/40">
                <th scope="row" className="px-4 py-3 text-left">
                  <span className="block font-bold">{c.name}</span>
                  {c.department && <span className="block text-xs font-normal text-foreground-muted">{c.department}</span>}
                </th>
                {shows("yearly") && <td className="px-4 py-3 text-right font-semibold tabular-nums">{money(who === "old" ? c.totals.oldYearly : c.totals.yearly)}</td>}
                {shows("yearly") && <td className="px-4 py-3 text-foreground-muted">{set ? (PLAN_TYPES.find((t) => t.value === c.plan?.type)?.label ?? "Not chosen") : <Badge tone="neutral">Not set</Badge>}</td>}
                {shows("separate") && <td className="px-4 py-3 text-right tabular-nums">{money(sumOf(c, "separate", who))}</td>}
                {shows("admission") && <td className="px-4 py-3 text-right tabular-nums">{money(sumOf(c, "admission", who))}</td>}
                <td className="px-4 py-3 text-right font-bold tabular-nums">{money(who === "old" ? c.totals.existingStudent : c.totals.newStudent)}</td>
                <td className="px-3 py-2 text-right">
                  <Button variant="outline" size="sm" aria-label={`View ${c.name}`} onClick={() => open(c.id)}>
                    {set ? "View" : "Set fees"}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

/**
 * Fees > Fee structure (`/fees/structure?for=&class=&type=`): four cards that sum up what is shown, the New student and Old student tabs
 * (every amount on the page is the open tab's; both are the same until the school changes one), the filters (the academic year, a class or
 * every class with arrows to step through them, a kind of fee), then every class in one table, or the class chosen in four numbered parts
 * that open and close (the yearly fee, how it is paid, the separate fees, the admission fees). Download PDF prints what is shown; the fee
 * reminder is the school's.
 */
export default function FeeStructurePage() {
  const can = useCan();
  const readOnlyYear = useReadOnlyYear();
  const mayChange = can("fees.manage") && !readOnlyYear;
  const { push } = useToast();
  const [params, setParams] = useSearchParams();
  const years = useYearView();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [printing, setPrinting] = useState(false);
  const donePrinting = useCallback(() => setPrinting(false), []);
  const res = useGetFeeStructureQuery();
  const [removeDiscount] = useRemoveFullPayMutation();
  const data = res.data?.data;

  const type = (FEE_TYPES.some((t) => t.value === params.get("type")) ? params.get("type") : "all") as FeeType;
  const classId = params.get("class") ?? "";
  const who: StudentType = params.get("for") === "old" ? "old" : "new";
  const showFor = (next: StudentType) => {
    const to = new URLSearchParams(params);
    if (next === "old") to.set("for", next);
    else to.delete("for");
    setParams(to, { replace: true });
  };
  const filter = (patch: { class?: string; type?: FeeType }) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (!value || value === "all") next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };
  const reset = () => {
    setParams({}, { replace: true });
    setOpened({});
    // Back to the running year only when a past one is open (choosing it again would read the fees again for nothing).
    if (years.viewing) years.choose(null);
  };

  const shell = (body: ReactNode, actions?: ReactNode) => (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <FileText className="size-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-page-heading">Fee structure</h1>
            <p className="text-sm text-foreground-muted">{data?.year ? `What each class pays in ${data.year.name}` : "What each class pays"}</p>
            <PageBackNav className="mt-2" crumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Fee structure" }]} />
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {body}
    </div>
  );

  if (!data) {
    return shell(
      res.error ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the fees."}</p>
          <Button variant="outline" onClick={() => void res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : (
        <Skeleton className="h-72 rounded-2xl" />
      )
    );
  }
  const { year } = data;
  if (!year) {
    return shell(
      <StudentsNotice icon={CalendarX2} tone="warning" title="Your school has no current academic year yet">
        <p>Fees are set for an academic year. Set the year up on the dashboard first.</p>
      </StudentsNotice>
    );
  }
  if (data.classes.length === 0) {
    return shell(
      <StudentsNotice
        icon={School}
        tone="primary"
        title="Add your classes first"
        actions={
          <Link to="/school/classes" className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-white">
            Open Classes & Sections
          </Link>
        }
      />
    );
  }

  const klass = data.classes.find((c) => c.id === classId) ?? null;
  // The classes in teaching order, with "all classes" first: the arrows beside the Class box step through them.
  const steps = ["", ...data.classes.map((c) => c.id)];
  const at = Math.max(0, steps.indexOf(klass?.id ?? ""));
  const close = () => setDialog(null);
  const yearOptions = years.offered.length > 0 ? years.offered.map((y) => ({ value: y.id, label: y.name })) : [{ value: year.id, label: year.name }];

  const sections = data.sections;
  const firstFees = sections.find((s) => s.kind !== "plan");
  // Which sections are open: what the person chose, else the first one (and the instalments when they need fixing); a kind of fee chosen opens its sections.
  const isOpen = (s: FeeSection) => {
    if (type !== "all") return true;
    if (s.id in opened) return opened[s.id];
    return s.id === firstFees?.id || (s.kind === "plan" && !!klass?.plan && !klass.plan.matches);
  };
  const flip = (s: FeeSection) => setOpened((o) => ({ ...o, [s.id]: !isOpen(s) }));
  const shows = (s: FeeSection) => type === "all" || s.kind === type || (type === "yearly" && s.kind === "plan");

  const actions = (
    <>
      {mayChange && (
        <Button variant="outline" onClick={() => setDialog({ kind: "reminder" })}>
          <Bell className="size-4" aria-hidden />
          Fee reminder
        </Button>
      )}
      <Button variant="outline" onClick={() => setPrinting(true)}>
        <Download className="size-4" aria-hidden />
        Download PDF
      </Button>
    </>
  );

  const inSection = (s: FeeSection) => klass?.items.filter((i) => i.sectionId === s.id) ?? [];
  const otherHasFees = !!klass && data.classes.some((c) => c.id !== klass.id && c.items.length > 0);

  return shell(
    <>
      {readOnlyYear && <Badge tone="neutral">{year.name} is over: only to look at</Badge>}
      {/* The order of the Students page: the cards, then one row of filters on the page itself (no box around it). */}
      <FeeSummary classes={data.classes} klass={klass} who={who} />

      <PageTabs label="Whose fees to show" tabs={TABS} value={who} onChange={showFor} />

      {/* One line: the filters at the left, the class's own buttons at the right (it wraps only on a narrow screen). */}
      <section aria-label="Filters" className="flex flex-wrap items-center gap-2">
        <div className="w-36">
          <Select aria-label="Academic year" value={years.viewing?.id ?? year.id} options={yearOptions} disabled={yearOptions.length < 2} onChange={(id) => years.choose(id === years.running?.id ? null : id)} />
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" className="px-2.5" aria-label="Previous class" disabled={at <= 0} onClick={() => filter({ class: steps[at - 1] })}>
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <div className="w-44">
            <Select aria-label="Class" value={klass?.id ?? "all"} options={[{ value: "all", label: "All classes" }, ...data.classes.map((c) => ({ value: c.id, label: c.name }))]} onChange={(id) => filter({ class: id === "all" ? "" : id })} />
          </div>
          <Button variant="outline" className="px-2.5" aria-label="Next class" disabled={at >= steps.length - 1} onClick={() => filter({ class: steps[at + 1] })}>
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
        <div className="w-40">
          <Select aria-label="Fee type" value={type} options={FEE_TYPES} onChange={(t) => filter({ type: t as FeeType })} />
        </div>
        <Button variant="outline" onClick={reset}>
          <RotateCcw className="size-4" aria-hidden />
          Reset
        </Button>
        {klass && mayChange && (
          <div className="ml-auto flex items-center gap-2">
            {klass.items.length > 0 ? (
              <Button variant="outline" onClick={() => setDialog({ kind: "copy", fromId: klass.id })} disabled={data.classes.length < 2}>
                <Copy className="size-4" aria-hidden />
                Copy to classes
              </Button>
            ) : (
              otherHasFees && (
                <Button variant="outline" onClick={() => setDialog({ kind: "copy", toIds: [klass.id] })}>
                  <Copy className="size-4" aria-hidden />
                  Copy from another class
                </Button>
              )
            )}
            <Button variant="outline" onClick={() => setDialog({ kind: "sections" })}>
              <LayoutList className="size-4" aria-hidden />
              Edit sections
            </Button>
          </div>
        )}
      </section>

      <TabPanel tab={who}>
        {!klass ? (
          <EveryClass classes={data.classes} type={type} who={who} open={(id) => filter({ class: id })} />
        ) : (
          <div className="space-y-4">
            {/* The class is named in its box above. */}
            <h2 className="sr-only">{klass.name}</h2>

            {sections.filter(shows).map((s) => {
              const number = sections.indexOf(s) + 1;
              if (s.kind === "plan") {
                return (
                  <FeePart key={s.id} number={number} title={s.name} hint={HINTS.plan} badge={klass.plan ? countWords(klass.plan.instalments.length, "instalment") : "Not chosen"} open={isOpen(s)} onToggle={() => flip(s)}>
                    <PaidPart klass={klass} who={who} mayChange={mayChange} act={setDialog} />
                  </FeePart>
                );
              }
              const fees = inSection(s);
              const total = fees.filter((i) => !i.optional).reduce((t, i) => t + amountFor(i, who), 0);
              const badge = fees.length === 0 ? "None" : s.kind === "separate" ? countWords(fees.length, "fee") : rupees(total);
              return (
                <FeePart key={s.id} number={number} title={s.name} hint={HINTS[s.kind]} badge={badge} open={isOpen(s)} onToggle={() => flip(s)} add={mayChange ? <AddButton label={`Add to ${s.name}`} onClick={() => setDialog({ kind: "item", section: s })} /> : undefined}>
                  {fees.length === 0 ? (
                    <Empty>{s.id === "yearly" ? "No yearly fee yet" : "None"}</Empty>
                  ) : (
                    <FeeRows label={`${s.name} of ${klass.name}`} items={fees} who={who} dated={s.kind === "separate"} mayChange={mayChange} act={setDialog} totalled={s.kind === "yearly"} />
                  )}
                </FeePart>
              );
            })}
          </div>
        )}
      </TabPanel>

      {printing && (
        <PrintPortal onDone={donePrinting}>
          <FeePrint year={year.name} sections={sections} who={who} classes={klass ? [klass] : data.classes.filter((c) => c.items.length > 0)} />
        </PrintPortal>
      )}
      {klass && dialog?.kind === "item" && <FeeItemDialog classId={klass.id} className={klass.name} who={who} section={dialog.section} year={year} item={dialog.item} onClose={close} />}
      {klass && dialog?.kind === "plan" && <PlanDialog klass={klass} year={year} way={dialog.way} onClose={close} />}
      {klass && dialog?.kind === "discount" && <FullPayDialog klass={klass} year={year} onClose={close} />}
      {dialog?.kind === "reminder" && <ReminderDialog reminder={data.reminder} onClose={close} />}
      {dialog?.kind === "sections" && <SectionsDialog sections={sections} onClose={close} />}
      {dialog?.kind === "copy" && <CopyFeesDialog classes={data.classes} fromId={dialog.fromId} toIds={dialog.toIds} onClose={close} />}
      {klass && dialog?.kind === "removeItem" && <RemoveFeeDialog klass={klass} item={dialog.item} who={who} onClose={close} />}
      {klass && dialog?.kind === "removeDiscount" && (
        <ConfirmModal
          title={`Remove the discount of ${klass.name}?`}
          confirmLabel="Remove"
          onClose={close}
          onConfirm={async () => {
            await removeDiscount(klass.id).unwrap();
            push("success", "Discount removed");
          }}
        >
          <p>The fees stay as they are.</p>
        </ConfirmModal>
      )}
    </>,
    actions
  );
}
