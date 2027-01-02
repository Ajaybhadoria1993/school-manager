import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { CalendarX2, ChevronLeft, ChevronRight, CircleCheck, IndianRupee, RotateCcw, Search, Users, Wallet } from "lucide-react";
import { ClassMoneyCards } from "../../components/fees/ClassMoneyCards";
import { SummaryCard } from "../../components/fees/FeeSummary";
import { RemindButton } from "../../components/fees/RemindButton";
import { PrintButtons } from "../../components/print/PrintButtons";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { PageBackNav } from "../../components/ui/PageBackNav";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { useCan } from "../../hooks/useCan";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useYearView } from "../../hooks/useYearView";
import { feesApi, useGetStudentFeesQuery, useSetStudentTypeMutation } from "../../redux/api/feesApi";
import { useAppDispatch } from "../../redux/hooks";
import type { FeeMark, FeeShow, StudentFeeRow, StudentType } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { countWords, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { studentFeesSheet } from "../../utils/sheets/fees";
import { StudentTags } from "../../components/students/StudentTags";

/** The RTE, BPL, hosteler and tuition only students are chosen in the same box (2027-01-01, owner); the server is asked for them by `mark`. */
const MARK: Record<string, FeeMark> = { rte: "rte", bpl: "bpl", rteBpl: "any", hosteler: "hosteler", tuition: "tuition" };
const SHOW: { value: FeeShow | "rte" | "bpl" | "rteBpl" | "hosteler" | "tuition"; label: string }[] = [
  { value: "all", label: "All students" },
  { value: "due", label: "Fee due" },
  { value: "late", label: "Late" },
  { value: "paid", label: "Fully paid" },
  { value: "left", label: "Left school" },
  { value: "rte", label: "RTE students" },
  { value: "bpl", label: "BPL students" },
  { value: "rteBpl", label: "RTE or BPL" },
  { value: "hosteler", label: "Hostelers" },
  { value: "tuition", label: "Tuition only" },
];

const TH = "whitespace-nowrap px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-foreground-muted";
const NUM = "whitespace-nowrap px-4 py-2.5 text-right tabular-nums";

/** The students: who owes what, their parent, and (for the school) which are new or old. */
function Students({
  rows,
  picked,
  pick,
  mayPick,
  mayCollect,
  mayRemind,
  open,
}: {
  rows: StudentFeeRow[];
  picked: string[];
  pick: (ids: string[]) => void;
  mayPick: boolean;
  mayCollect: boolean;
  open: (id: string, pay?: boolean) => void;
  /** Not while an earlier year is looked at: nothing is sent from there. */
  mayRemind: boolean;
}) {
  const choosable = rows.filter((r) => r.type !== null).map((r) => r.studentId);
  const all = choosable.length > 0 && choosable.every((id) => picked.includes(id));
  return (
    <Card className="overflow-x-auto">
      <table aria-label="Students" className="w-full min-w-[52rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-background">
            {mayPick && (
              <th scope="col" className="w-10 px-4">
                <input type="checkbox" className="size-4 accent-[var(--color-primary)]" aria-label="Choose all students" checked={all} onChange={() => pick(all ? [] : choosable)} />
              </th>
            )}
            <th scope="col" className={TH}>Student</th>
            <th scope="col" className={TH}>Parent</th>
            <th scope="col" className={cn(TH, "text-right")}>Total fee</th>
            <th scope="col" className={cn(TH, "text-right")}>Paid</th>
            <th scope="col" className={cn(TH, "text-right")}>Still to pay</th>
            <th scope="col" className={cn(TH, "text-right")}>To pay now</th>
            <th scope="col" className="w-48"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-muted">
          {rows.map((r) => {
            const owed = r.dueNow + r.previousDue;
            return (
              // 2026-12-07, owner: the row opens the student's account (no Open button); a click on its tick, WhatsApp or Collect fee does only that.
              <tr
                key={r.studentId}
                className="cursor-pointer hover:bg-surface-muted/40"
                onClick={(e) => {
                  // A click in a window opened from the row (the question before a WhatsApp message) reaches here too: it is not a click on the row.
                  if (e.currentTarget.contains(e.target as Node) && !(e.target as HTMLElement).closest("a, button, input, label")) open(r.studentId);
                }}
              >
                {mayPick && (
                  <td className="px-4">
                    {r.type !== null && (
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--color-primary)]"
                        aria-label={`Choose ${r.name}`}
                        checked={picked.includes(r.studentId)}
                        onChange={() => pick(picked.includes(r.studentId) ? picked.filter((x) => x !== r.studentId) : [...picked, r.studentId])}
                      />
                    )}
                  </td>
                )}
                <th scope="row" className="px-4 py-2.5 text-left">
                  <span className="flex flex-wrap items-center gap-1.5 font-bold">
                    <Link to={`/fees/students/${r.studentId}`} className="hover:text-primary-deep hover:underline">
                      {r.name}
                    </Link><StudentTags id={r.studentId} />
                    {r.type === "old" && <Badge tone="neutral">Old</Badge>}
                    {r.type === "new" && <Badge tone="primary">New</Badge>}
                    {r.custom && <Badge tone="info">Own fees</Badge>}
                    {r.left && <Badge tone="danger">Left</Badge>}
                  </span>
                  <span className="block text-xs font-normal text-foreground-muted">{`${r.classLabel} · ${r.admissionNumber}`}</span>
                </th>
                <td className="px-4 py-2.5">
                  {r.guardian ? (
                    <>
                      {r.guardian.name}
                      {r.guardian.mobile && <span className="block text-xs text-foreground-muted">{r.guardian.mobile}</span>}
                    </>
                  ) : (
                    "-"
                  )}
                </td>
                <td className={NUM}>{rupees(r.total)}</td>
                <td className={cn(NUM, "text-success")}>{rupees(r.paid)}</td>
                <td className={cn(NUM, "font-bold")}>
                  {rupees(r.due)}
                  {r.previousDue > 0 && <span className="block text-xs font-semibold text-danger">{`+ ${rupees(r.previousDue)} earlier`}</span>}
                </td>
                <td className={cn(NUM, owed > 0 && "font-bold text-danger")}>{rupees(r.dueNow)}</td>
                <td className="px-3 py-1.5 text-right">
                  <span className="inline-flex gap-1.5">
                    {mayRemind && owed > 0 && r.guardian?.mobile && !r.left && (
                      <RemindButton studentId={r.studentId} name={r.name} mobile={r.guardian.mobile} small />
                    )}
                    {mayCollect && r.due + r.previousDue > 0 && (
                      <Button size="sm" aria-label={`Collect fee of ${r.name}`} onClick={() => open(r.studentId, true)}>
                        <IndianRupee className="size-4" aria-hidden />
                        Collect fee
                      </Button>
                    )}
                  </span>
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
 * Fees > Student fees (`/fees/students?class=&show=&q=&page=`): what the school should get, has got and is still owed, and today's collection;
 * every class as a card, or the students of a class, a search or a filter. Students are marked new or old here (many at once), and a
 * parent is reminded on WhatsApp, once the school confirms it.
 */
export default function StudentFeesPage() {
  const can = useCan();
  const readOnly = useReadOnlyYear();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { push } = useToast();
  const years = useYearView();
  const [params, setParams] = useSearchParams();
  const classId = params.get("class") ?? "";
  const show = SHOW.find((s) => s.value === params.get("show"))?.value ?? "all";
  const marked = MARK[show];
  const q = params.get("q") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [text, setText] = useState(q);
  const settled = useDebouncedValue(text.trim());
  const [picked, setPicked] = useState<string[]>([]);
  const res = useGetStudentFeesQuery({ classId: classId || undefined, ...(marked ? { mark: marked } : { show: show as FeeShow }), q: q || undefined, page });
  const [setType, typing] = useSetStudentTypeMutation();
  // While another class or page is on its way the one on screen stays, so the page does not jump.
  const data = res.data?.data;
  const mayPick = can("fees.manage") && !readOnly;

  const filter = (patch: Record<string, string>, keepPage = false) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (!value || value === "all") next.delete(key);
      else next.set(key, value);
    }
    if (!keepPage) next.delete("page");
    setPicked([]);
    setParams(next, { replace: true });
  };
  // The search asks the server once the typing stops.
  useEffect(() => {
    if (settled !== q && settled === text.trim()) filter({ q: settled });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled]);

  const reset = () => {
    setText("");
    setPicked([]);
    setParams({}, { replace: true });
    if (years.viewing) years.choose(null);
  };

  const shell = (body: ReactNode, actions?: ReactNode) => (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Wallet className="size-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-page-heading">Student fees</h1>
            <p className="text-sm text-foreground-muted">{data?.year ? `What every student pays in ${data.year.name}` : "What every student pays"}</p>
            <PageBackNav className="mt-2" crumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Student fees" }]} />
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
  const { year, summary } = data;
  if (!year) {
    return shell(
      <StudentsNotice icon={CalendarX2} tone="warning" title="Your school has no current academic year yet">
        <p>Fees are for an academic year. Set the year up on the dashboard first.</p>
      </StudentsNotice>
    );
  }

  const klass = data.classes.find((c) => c.id === classId) ?? null;
  const steps = ["", ...data.classes.map((c) => c.id)];
  const at = Math.max(0, steps.indexOf(klass?.id ?? ""));
  const yearOptions = years.offered.length > 0 ? years.offered.map((y) => ({ value: y.id, label: y.name })) : [{ value: year.id, label: year.name }];
  const pages = Math.max(1, Math.ceil(data.count / data.pageSize));
  // Collect fee opens the student's fees with the payment window open (2026-12-07).
  const open = (id: string, pay = false) => void navigate(`/fees/students/${id}${pay ? "?pay=1" : ""}`);

  async function mark(type: StudentType) {
    try {
      const done = await setType({ studentIds: picked, type }).unwrap();
      push("success", `${countWords(done.data.changed, "student")} marked ${type}`);
      setPicked([]);
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  /** Every student of what is chosen, not only this page of them. With nothing chosen (the classes as cards) it is the list to collect from: the students whose fees are due. */
  async function paper() {
    const shown: FeeShow = marked ? "all" : data!.items === null ? "due" : (show as FeeShow);
    const whole = (await dispatch(feesApi.endpoints.getStudentFees.initiate({ classId: classId || undefined, mark: marked, show: shown, q: q || undefined, all: true }, { subscribe: false, forceRefetch: true })).unwrap()).data;
    const chosen = SHOW.find((s) => s.value === show && s.value !== "all" && s.value !== "due")?.label;
    return [studentFeesSheet(whole, shown === "due" ? "Students with fees due" : "Student fees", [[klass?.name, chosen, q && `Search: ${q}`].filter(Boolean).join(" · ")].filter(Boolean))];
  }

  return shell(
    <>
      {readOnly && <Badge tone="neutral">{year.name} is over: only to look at</Badge>}
      <section aria-label="Summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard icon={IndianRupee} tone="blue" label="Total fee" value={rupees(summary.total)} hint={countWords(summary.students, "student")} />
        <SummaryCard icon={CircleCheck} tone="green" label="Paid" value={rupees(summary.paid)} />
        <SummaryCard
          icon={Users}
          tone="orange"
          label="Still to pay"
          value={rupees(summary.due)}
          hint={[`${rupees(summary.dueNow)} to pay now`, summary.previousDue > 0 ? `+ ${rupees(summary.previousDue)} earlier years` : null].filter(Boolean).join(" · ")}
        />
        <SummaryCard icon={Wallet} tone="purple" label="Collected today" value={rupees(summary.today)} />
      </section>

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
          <Select aria-label="Show" value={show} options={SHOW} onChange={(v) => filter({ show: v })} />
        </div>
        <div className="w-64">
          <Input icon={Search} aria-label="Search students" placeholder="Name, admission no. or mobile" value={text} maxLength={60} onChange={(e) => setText(e.target.value)} />
        </div>
        <Button variant="outline" onClick={reset}>
          <RotateCcw className="size-4" aria-hidden />
          Reset
        </Button>
      </section>

      {picked.length > 0 && (
        <div role="region" aria-label="Chosen students" className="flex flex-wrap items-center gap-2 rounded-xl bg-primary-soft px-4 py-2.5 text-sm font-semibold text-primary-deep">
          <span className="mr-2">{countWords(picked.length, "student")} chosen</span>
          <Button variant="outline" size="sm" disabled={typing.isLoading} onClick={() => void mark("new")}>
            Mark new
          </Button>
          <Button variant="outline" size="sm" disabled={typing.isLoading} onClick={() => void mark("old")}>
            Mark old
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setPicked([])}>
            Clear
          </Button>
        </div>
      )}

      {data.items === null ? (
        <ClassMoneyCards label="Fees by class" classes={data.classes} open={(id) => filter({ class: id })} />
      ) : data.items.length === 0 ? (
        <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No student here</Card>
      ) : (
        <div className={cn("space-y-3", res.isFetching && "opacity-70")}>
          <Students rows={data.items} picked={picked} pick={setPicked} mayPick={mayPick} mayCollect={can("fees.collect") && !readOnly} mayRemind={!readOnly} open={open} />
          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm">
              <span className="text-foreground-muted">{`Page ${data.page} of ${pages} · ${countWords(data.count, "student")}`}</span>
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => filter({ page: String(page - 1) }, true)}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => filter({ page: String(page + 1) }, true)}>
                Next
              </Button>
            </nav>
          )}
        </div>
      )}
    </>,
    <PrintButtons make={paper} disabled={data.items?.length === 0} />
  );
}
