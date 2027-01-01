import { useCallback, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { AlarmClock, Bell, CalendarX2, ChevronLeft, ChevronRight, Copy, Download, FileText, LayoutList, RotateCcw, School } from "lucide-react";
import { ConfirmModal } from "../../components/classes/ConfirmModal";
import { PrintPortal } from "../../components/documents/PrintPortal";
import { CopyFeesDialog } from "../../components/fees/CopyFeesDialog";
import { FeeItemDialog } from "../../components/fees/FeeItemDialog";
import { ClassFeeCards } from "../../components/fees/ClassFeeCards";
import { AddButton, EmptyPart, FeePart, FeeRows, PaidPart, type FeeAction } from "../../components/fees/FeeParts";
import { FeePrint } from "../../components/fees/FeePrint";
import { FeeSummary } from "../../components/fees/FeeSummary";
import { FullPayDialog } from "../../components/fees/FullPayDialog";
import { PlanDialog } from "../../components/fees/PlanDialog";
import { LateFineDialog } from "../../components/fees/LateFineDialog";
import { ReminderDialog } from "../../components/fees/ReminderDialog";
import { RemoveFeeDialog } from "../../components/fees/RemoveFeeDialog";
import { RteBplFees } from "../../components/fees/RteBplFees";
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
import { useCan } from "../../hooks/useCan";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useYearView } from "../../hooks/useYearView";
import { useGetFeeStructureQuery, useRemoveFullPayMutation } from "../../redux/api/feesApi";
import type { FeeGroup, FeeSection, StudentType } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { amountFor, countWords, dayInIndia, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";

type FeeType = "all" | FeeGroup;
const FEE_TYPES: { value: FeeType; label: string }[] = [
  { value: "all", label: "All fee types" },
  { value: "admission", label: "At admission" },
  { value: "yearly", label: "Yearly fee" },
  { value: "separate", label: "Separate fees" },
];
type Dialog = FeeAction | { kind: "reminder" } | { kind: "lateFine" } | { kind: "sections" } | { kind: "copy"; fromId?: string; toIds?: string[] };

/** The line under a section's name, by how its fees are paid. */
const HINTS: Record<FeeSection["kind"], string> = {
  admission: "Paid once, when the child joins",
  yearly: "The fee for the whole year",
  plan: "Instalments and their due dates",
  separate: "Each with its own due date",
};
/** What an empty section says. */
const NONE: Record<FeeGroup, string> = {
  admission: "No admission fee yet",
  yearly: "No yearly fee yet",
  separate: "No separate fee yet",
};

const TABS: PageTab<StudentType>[] = [
  { id: "new", label: "New student" },
  { id: "old", label: "Old student" },
];

/**
 * Fees > Fee structure (`/fees/structure?for=&class=&type=`): four cards that sum up what is shown, the New student and Old student tabs
 * (every amount on the page is the open tab's; both are the same until the school changes one), the filters (the academic year, a class or
 * every class with arrows to step through them, a kind of fee), then every class as a card, or the class chosen in its sections, all open, in
 * the school's order (to start with: at admission, the yearly fee, how it is paid, the separate fees). Download PDF prints what is shown; the
 * fee reminder is the school's. A new session starts with the fees of the one before (2026-12-30), and the page says so until they are changed.
 */
export default function FeeStructurePage() {
  const can = useCan();
  const readOnlyYear = useReadOnlyYear();
  const mayChange = can("fees.manage") && !readOnlyYear;
  // The students' own fees are for whoever takes or sets fees (the server holds the list to the same).
  const seesStudents = can("fees.collect") || can("fees.manage");
  const { push } = useToast();
  const [params, setParams] = useSearchParams();
  const years = useYearView();
  const [dialog, setDialog] = useState<Dialog | null>(null);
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
    // Back to the running year only when a past one is open (choosing it again would read the fees again for nothing).
    if (years.viewing) years.choose(null);
  };

  const withFees = data?.classes.filter((c) => c.items.length > 0) ?? [];
  const sameAs = withFees.every((c) => c.sameAs) ? withFees[0]?.sameAs : null;
  const about = `What each class pays${data?.year ? ` in ${data.year.name}` : ""}${sameAs ? `, carried over from ${sameAs}${mayChange ? " until you change it" : ""}` : ""}`;

  const shell = (body: ReactNode, actions?: ReactNode) => (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <FileText className="size-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-page-heading">Fee structure</h1>
            <p className="text-sm text-foreground-muted">{about}</p>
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
          <Link to="/school-class" className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-white">
            Open Classes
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
  const shows = (s: FeeSection) => type === "all" || s.kind === type || (type === "yearly" && s.kind === "plan");
  const feeSections = sections.filter((s) => s.kind !== "plan" && shows(s));
  const planSection = sections.find((s) => s.kind === "plan" && shows(s));

  const actions = (
    <>
      {mayChange && (
        <Button variant="outline" onClick={() => setDialog({ kind: "reminder" })}>
          <Bell className="size-4" aria-hidden />
          Fee reminder
        </Button>
      )}
      {mayChange && (
        <Button variant="outline" onClick={() => setDialog({ kind: "lateFine" })}>
          <AlarmClock className="size-4" aria-hidden />
          {data.lateFine ? "Late fine: on" : "Late fine"}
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

      {!klass && seesStudents && <RteBplFees mayChange={mayChange} />}

      <TabPanel tab={who}>
        {!klass ? (
          <ClassFeeCards classes={data.classes} type={type} who={who} open={(id) => filter({ class: id })} />
        ) : (
          <div className="space-y-4">
            {/* The class is named in its box above. */}
            <h2 className="sr-only">{klass.name}</h2>

            {/* The fees side by side on one line (2026-12-07, owner), in the school's order; how the yearly fee is paid under them. */}
            {feeSections.length > 0 && (
              <div className={cn("grid items-stretch gap-4", feeSections.length >= 3 ? "lg:grid-cols-3" : feeSections.length === 2 && "lg:grid-cols-2")}>
                {feeSections.map((s) => {
                  const fees = inSection(s);
                  const total = fees.filter((i) => !i.optional).reduce((t, i) => t + amountFor(i, who), 0);
                  const add = (text?: string) => (mayChange ? <AddButton label={`Add to ${s.name}`} text={text} onClick={() => setDialog({ kind: "item", section: s })} /> : undefined);
                  return (
                    <FeePart key={s.id} kind={s.kind} title={s.name} hint={HINTS[s.kind]} badge={fees.length > 0 ? rupees(total) : undefined} add={fees.length > 0 ? add() : undefined}>
                      {fees.length === 0 ? (
                        <EmptyPart text={NONE[s.kind as FeeGroup]} add={add("Add fee")} />
                      ) : (
                        <FeeRows label={`${s.name} of ${klass.name}`} items={fees} who={who} dated={s.kind === "separate"} mayChange={mayChange} act={setDialog} totalled={fees.length > 1} />
                      )}
                    </FeePart>
                  );
                })}
              </div>
            )}
            {planSection && (
              <FeePart kind="plan" title={planSection.name} hint={HINTS.plan} badge={klass.plan ? countWords(klass.plan.instalments.length, "instalment") : undefined}>
                <PaidPart klass={klass} who={who} mayChange={mayChange} act={setDialog} />
              </FeePart>
            )}
            {klass.updatedAt && (
              <p className="text-xs text-foreground-muted">
                {klass.sameAs ? `Carried over from ${klass.sameAs}. No changes yet.` : `Last changed on ${dayInIndia(klass.updatedAt)}${klass.updatedBy ? ` by ${klass.updatedBy}` : ""}`}
              </p>
            )}
          </div>
        )}
      </TabPanel>

      {klass && seesStudents && <RteBplFees key={klass.id} classId={klass.id} mayChange={mayChange} />}

      {printing && (
        <PrintPortal onDone={donePrinting}>
          <FeePrint year={year.name} sections={sections} who={who} classes={klass ? [klass] : data.classes.filter((c) => c.items.length > 0)} />
        </PrintPortal>
      )}
      {klass && dialog?.kind === "item" && <FeeItemDialog classId={klass.id} className={klass.name} who={who} section={dialog.section} year={year} item={dialog.item} onClose={close} />}
      {klass && dialog?.kind === "plan" && <PlanDialog klass={klass} year={year} way={dialog.way} onClose={close} />}
      {klass && dialog?.kind === "discount" && <FullPayDialog klass={klass} year={year} onClose={close} />}
      {dialog?.kind === "reminder" && <ReminderDialog reminder={data.reminder} onClose={close} />}
      {dialog?.kind === "lateFine" && <LateFineDialog lateFine={data.lateFine} onClose={close} />}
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
