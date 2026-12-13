import { useMemo, useState } from "react";
import { CheckCheck, CircleAlert, ClipboardList, Hourglass, Rocket, Save, Send, Undo2, X } from "lucide-react";
import { STUDENT_APPROVERS } from "../../constants/students";
import { useGetAcademicYearsQuery } from "../../redux/api/academicsApi";
import {
  useCancelPromotionMutation,
  useCheckResultsMutation,
  useGetPromotionQuery,
  useStartPromotionMutation,
  useSubmitPromotionMutation,
  useUpdatePromotionMutation,
} from "../../redux/api/studentsApi";
import { academicsApi } from "../../redux/api/academicsApi";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import { formatDay, nextYearAfter } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { plural, sectionedName } from "../../utils/academics";
import { istDay } from "../../utils/students";
import type { Promotion, PromotionChange, PromotionEntry, PromotionOutcome } from "../../types";
import { ConfirmModal } from "../../components/classes/ConfirmModal";
import { PendingResults } from "../../components/students/promotion/PendingResults";
import { ApproveDialog, RejectDialog } from "../../components/students/promotion/PromotionDialogs";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";

const OUTCOMES: { value: PromotionOutcome; label: "Promote" | "Stay" | "Pending" | "Leave" }[] = [
  { value: "promote", label: "Promote" },
  { value: "retain", label: "Stay" },
  { value: "pending", label: "Pending" },
  { value: "leave", label: "Leave" },
];
const STATUS: Record<string, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-surface-muted text-foreground-muted" },
  submitted: { label: "Waiting for approval", className: "bg-warning-soft text-warning" },
  approved: { label: "Approved", className: "bg-success-soft text-success" },
};

/**
 * Manage school > Promotion (`/school/promotion`): who goes to which class when the running year ends. The list is made for the next
 * year (the server makes that year with it) with a suggestion for every student (the next class, the same section; leave from the last class), changed here (each student
 * promotes, stays or leaves; a class can be sent to another class as a whole), saved. The school admin promotes in one step; others send
 * it for approval and the admin approves (or sends it back with a note). The students move when the next year starts by itself. Changes are kept in the
 * page until Save changes (one request with only what changed); the list is one piece, so every action answers with the whole list.
 *
 * Results (2026-12-04): Check results reads each student's percent from the exam chosen (under the pass percent in any subject: Stay), a
 * percent can also be typed, and a student whose result has not come is marked Pending. Once the new year has started, whoever is not
 * promoted yet is listed on top.
 */
export default function PromotionPage() {
  const role = useAppSelector((state) => state.auth.user?.role);
  const yearsRes = useGetAcademicYearsQuery();
  const years = yearsRes.data?.data ?? [];
  const next = years.find((y) => y.status === "pending");
  const running = years.find((y) => y.status === "active");
  const dispatch = useAppDispatch();
  // The next year as it is, or as it will be made.
  const coming = next ?? (running ? { ...nextYearAfter(running), id: "" } : null);
  const promotionRes = useGetPromotionQuery(next?.id ?? "", { skip: !next });
  const [start, { isLoading: starting }] = useStartPromotionMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const promotion = promotionRes.data?.data ?? null;

  const title = promotion ? `Promote ${promotion.fromYear.name} to ${promotion.toYear.name}` : "Promotion";

  return (
    <div className="space-y-6">
      <StudentFormHeader title={title} subtitle="Who goes to which class when the year ends." crumbs={[{ label: "Academic years", to: "/school/academic-years" }]} />

      <PendingResults mayEnter={!!role && (STUDENT_APPROVERS as readonly string[]).includes(role)} />

      {yearsRes.isLoading || (next && promotionRes.isLoading) ? (
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : (yearsRes.error && !yearsRes.data) || (promotionRes.error && !promotionRes.data) ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-danger">{getApiError(yearsRes.error ?? promotionRes.error)?.message ?? "Could not load the promotion."}</p>
          <Button
            variant="outline"
            onClick={() => {
              void yearsRes.refetch();
              void promotionRes.refetch();
            }}
          >
            Try again
          </Button>
        </Card>
      ) : !running || !coming ? (
        <StudentsNotice icon={Rocket} tone="primary" title="Your school has no running academic year yet">
          <p>Set up the running year on the dashboard first.</p>
        </StudentsNotice>
      ) : !promotion ? (
        <StudentsNotice
          icon={ClipboardList}
          tone="primary"
          title={`Promote the students of ${running.name}`}
          actions={
            <Button
              loading={starting}
              onClick={async () => {
                setProblem(null);
                try {
                  await start().unwrap();
                  // The next year was made with the list: read the years again.
                  if (!next) dispatch(academicsApi.util.invalidateTags(["AcademicYear"]));
                } catch (err) {
                  setProblem(getApiError(err)?.message ?? "Could not make the list. Please try again.");
                }
              }}
            >
              Make the promotion list
            </Button>
          }
        >
          <p>
            Every student of {running.name} gets a suggestion: the next class, in the same section. They move when {coming.name} starts by itself on{" "}
            {formatDay(coming.startDate)}.
          </p>
          {problem && <p className="font-semibold text-danger">{problem}</p>}
        </StudentsNotice>
      ) : (
        <PromotionList key={promotion.id} promotion={promotion} startsOn={coming.startDate} role={role} />
      )}
    </div>
  );
}

function PromotionList({ promotion, startsOn, role }: { promotion: Promotion; startsOn: string; role: string | undefined }) {
  const { push } = useToast();
  const mayApprove = !!role && (STUDENT_APPROVERS as readonly string[]).includes(role);
  const [update, { isLoading: saving }] = useUpdatePromotionMutation();
  const [submit, { isLoading: sending }] = useSubmitPromotionMutation();
  const [cancel] = useCancelPromotionMutation();
  const [edits, setEdits] = useState<Record<string, PromotionChange>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"approve" | "reject" | "cancel" | null>(null);
  const [checkResults, { isLoading: checking }] = useCheckResultsMutation();
  const exams = promotion.exams ?? [];
  const [examId, setExamId] = useState(promotion.resultExam?.id ?? "");
  const passPercent = promotion.passPercent ?? 33;
  const [pass, setPass] = useState(String(passPercent));
  const passWanted = Number(pass);
  const passFits = Number.isInteger(passWanted) && passWanted >= 1 && passWanted <= 100;

  const editable = promotion.status === "draft";
  const changed = Object.keys(edits).length;
  const targetName = (classId: string) => promotion.targets.find((t) => t.classId === classId)?.className ?? "";
  const targetSplit = (classId: string) => (promotion.targets.find((t) => t.classId === classId)?.sections.length ?? 0) > 1;

  /** What an entry is, with the person's unsaved change over it. */
  const outcomeOf = (e: PromotionEntry): PromotionOutcome => edits[e.studentId]?.outcome ?? e.outcome;
  const counts = promotion.entries.reduce(
    (sum, e) => {
      sum[outcomeOf(e)] += 1;
      return sum;
    },
    { promote: 0, retain: 0, pending: 0, leave: 0 }
  );
  const lastClassId = promotion.targets.at(-1)?.classId;

  /** The percent shown for a student: the one typed and not saved yet, else the saved one. */
  const percentOf = (e: PromotionEntry) => {
    const typed = edits[e.studentId]?.percent;
    return typed !== undefined ? typed : (e.result?.percent ?? null);
  };

  /** A percent typed decides: under the pass percent stays, else goes on (from the last class: leaves). */
  function typePercent(e: PromotionEntry, text: string) {
    const percent = text === "" ? null : Math.min(100, Math.max(0, Number(text)));
    const outcome: PromotionOutcome = percent === null ? e.outcome : percent < passPercent ? "retain" : e.from.classId === lastClassId ? "leave" : "promote";
    change([{ entry: e, change: { studentId: e.studentId, outcome, percent } }]);
  }

  async function check() {
    setProblem(null);
    try {
      const res = await checkResults({ id: promotion.id, examId, passPercent: passWanted }).unwrap();
      push("success", res.message ?? "Results read");
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not read the results. Please try again.");
    }
  }

  const groups = useMemo(() => {
    const byClass = new Map<string, { classId: string; className: string; entries: PromotionEntry[] }>();
    for (const e of promotion.entries) {
      const group = byClass.get(e.from.classId) ?? { classId: e.from.classId, className: e.from.className, entries: [] };
      group.entries.push(e);
      byClass.set(e.from.classId, group);
    }
    return [...byClass.values()];
  }, [promotion.entries]);

  /** Records a change for a student; a change that puts the student back as saved is no change. */
  function change(list: { entry: PromotionEntry; change: PromotionChange }[]) {
    setEdits((previous) => {
      const next = { ...previous };
      for (const { entry, change: c } of list) {
        // A percent typed before stays when the outcome is pressed after it.
        const percent = c.percent !== undefined ? c.percent : previous[entry.studentId]?.percent;
        const typed = percent !== undefined && percent !== (entry.result?.percent ?? null);
        const same = !typed && c.outcome === entry.outcome && (c.outcome !== "promote" || !c.classId || c.classId === entry.to?.classId);
        const { percent: _percent, ...rest } = c;
        if (same) delete next[entry.studentId];
        else next[entry.studentId] = typed ? { ...rest, percent } : rest;
      }
      return next;
    });
  }

  const placeText = (e: PromotionEntry) => {
    const c = edits[e.studentId];
    const outcome = outcomeOf(e);
    if (outcome === "leave") return "Leaves the school";
    if (outcome === "retain") return `Stays in ${e.from.className}`;
    if (outcome === "pending") return `Stays in ${e.from.className} until the result`;
    if (c && (c.classId || e.outcome !== "promote")) return c.classId ? `${targetName(c.classId)}${targetSplit(c.classId) ? " (section set on save)" : ""}` : "The next class (set on save)";
    return e.to ? sectionedName(e.to.className, e.to.sectionName, e.to.sectionCount) : "Not chosen";
  };

  async function save() {
    setProblem(null);
    try {
      const res = await update({ id: promotion.id, entries: Object.values(edits) }).unwrap();
      setEdits({});
      push("success", res.message ?? "Saved");
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not save the changes. Please try again.");
    }
  }

  async function send() {
    setProblem(null);
    try {
      const res = await submit(promotion.id).unwrap();
      push("success", res.message ?? "Sent for approval");
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not send the list. Please try again.");
    }
  }

  const status = STATUS[promotion.status] ?? STATUS.draft;
  const rejected = promotion.status === "draft" && promotion.decision?.outcome === "rejected" ? promotion.decision : null;

  return (
    <>
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className={cn("rounded-full px-3 py-1 text-xs font-bold", status.className)}>{status.label}</span>
          <p className="text-sm font-semibold text-foreground" aria-live="polite">
            {plural(promotion.summary.total, "student")}: {counts.promote} go on · {counts.retain} stay{counts.pending > 0 ? ` · ${counts.pending} result pending` : ""} · {counts.leave} leaving
          </p>
          <p className="text-xs text-foreground-muted">
            Made by {promotion.createdBy.name} on {formatDay(istDay(promotion.createdAt))}
          </p>
        </div>

        {rejected && (
          <p className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning-soft/60 px-4 py-3 text-sm text-foreground">
            <Undo2 className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>
              Sent back by {rejected.by.name}
              {rejected.note ? `: ${rejected.note}` : ". Change what is needed and send it again."}
            </span>
          </p>
        )}
        {promotion.status === "submitted" && (
          <p className="flex items-center gap-2 rounded-xl bg-warning-soft/60 px-4 py-3 text-sm text-foreground">
            <Hourglass className="size-4 shrink-0 text-warning" aria-hidden />
            {mayApprove ? "Waiting for your approval." : "Waiting for the school admin to approve. Nothing can be changed until they decide."}
          </p>
        )}
        {promotion.status === "approved" && promotion.decision && (
          <p className="flex items-center gap-2 rounded-xl bg-success-soft/60 px-4 py-3 text-sm text-foreground">
            <CheckCheck className="size-4 shrink-0 text-success" aria-hidden />
            Approved by {promotion.decision.by.name} on {formatDay(istDay(promotion.decision.at))}. The students move to their new classes on {formatDay(startsOn)}, when {promotion.toYear.name} starts by
            itself; those who leave become inactive then.
          </p>
        )}
        {problem && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {problem}
          </p>
        )}

        {editable && exams.length > 0 && (
          <div role="group" aria-label="Results" className="flex flex-wrap items-center gap-2 border-t border-surface-muted pt-4">
            <span className="text-sm font-semibold text-foreground">Result from</span>
            <div className="w-56">
              <Select id="result-exam" aria-label="Exam" value={examId} placeholder="Choose an exam" options={exams.map((e) => ({ value: e.id, label: e.name }))} onChange={setExamId} />
            </div>
            <label htmlFor="pass-percent" className="text-sm font-semibold text-foreground">
              Pass %
            </label>
            <Input id="pass-percent" type="number" min={1} max={100} value={pass} onChange={(e) => setPass(e.target.value)} className="w-20" />
            <Button variant="outline" disabled={!examId || !passFits || changed > 0} loading={checking} onClick={() => void check()} title={changed > 0 ? "Save your changes first" : undefined}>
              Check results
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <>
              {changed > 0 && (
                <Button variant="ghost" onClick={() => setEdits({})} disabled={saving}>
                  <X className="size-4" aria-hidden />
                  Discard changes
                </Button>
              )}
              <Button variant="outline" disabled={changed === 0} loading={saving} onClick={() => void save()}>
                <Save className="size-4" aria-hidden />
                {changed > 0 ? `Save changes (${changed})` : "Save changes"}
              </Button>
              {mayApprove ? (
                <Button disabled={changed > 0 || saving} onClick={() => setDialog("approve")} title={changed > 0 ? "Save your changes first" : undefined}>
                  <CheckCheck className="size-4" aria-hidden />
                  Promote
                </Button>
              ) : (
                <Button disabled={changed > 0 || saving} loading={sending} onClick={() => void send()} title={changed > 0 ? "Save your changes first" : undefined}>
                  <Send className="size-4" aria-hidden />
                  Send for approval
                </Button>
              )}
            </>
          )}
          {promotion.status === "submitted" && mayApprove && (
            <>
              <Button onClick={() => setDialog("approve")}>
                <CheckCheck className="size-4" aria-hidden />
                Approve
              </Button>
              <Button variant="outline" onClick={() => setDialog("reject")}>
                <Undo2 className="size-4" aria-hidden />
                Send back
              </Button>
            </>
          )}
          <Button variant="ghost" className="ml-auto text-danger hover:bg-danger-soft hover:text-danger" onClick={() => setDialog("cancel")}>
            Cancel the list
          </Button>
        </div>
      </Card>

      {groups.map((group) => (
        <section key={group.classId} aria-label={group.className} className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-background px-4 py-3">
            <h2 className="text-section-heading">{group.className}</h2>
            <p className="text-xs font-semibold text-foreground-muted">{plural(group.entries.length, "student")}</p>
            {editable && (
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <div className="w-44">
                  <Select
                    id={`goes-to-${group.classId}`}
                    aria-label={`Send all of ${group.className} to`}
                    value=""
                    placeholder="Send all to…"
                    options={promotion.targets.map((t) => ({ value: t.classId, label: t.className }))}
                    onChange={(classId) => change(group.entries.map((entry) => ({ entry, change: { studentId: entry.studentId, outcome: "promote", classId } })))}
                  />
                </div>
                <Button variant="outline" size="sm" onClick={() => change(group.entries.map((entry) => ({ entry, change: { studentId: entry.studentId, outcome: "retain" } })))}>
                  All stay in {group.className}
                </Button>
                <Button variant="outline" size="sm" onClick={() => change(group.entries.map((entry) => ({ entry, change: { studentId: entry.studentId, outcome: "pending" } })))}>
                  All result pending
                </Button>
                <Button variant="outline" size="sm" onClick={() => change(group.entries.map((entry) => ({ entry, change: { studentId: entry.studentId, outcome: "leave" } })))}>
                  Nobody continues
                </Button>
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm" aria-label={`Students of ${group.className}`}>
            <thead>
              <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wider text-foreground-muted">
                <th scope="col" className="px-4 py-2">
                  Student
                </th>
                {/* A class with one section is just the class: no Section column. */}
                {group.entries.some((entry) => entry.from.sectionCount > 1) && (
                  <th scope="col" className="hidden px-4 py-2 sm:table-cell">
                    Section
                  </th>
                )}
                <th scope="col" className="px-4 py-2">
                  Result %
                </th>
                <th scope="col" className="px-4 py-2">
                  What happens
                </th>
                <th scope="col" className="px-4 py-2">
                  In {promotion.toYear.name}
                </th>
              </tr>
            </thead>
            <tbody>
              {group.entries.map((e) => {
                const outcome = outcomeOf(e);
                return (
                  <tr key={e.studentId} className={cn("border-t border-surface-muted", edits[e.studentId] && "bg-warning-soft/40")}>
                    <td className="px-4 py-2.5">
                      <span className="block font-semibold text-foreground">{e.name}</span>
                      <span className="block font-mono text-xs text-foreground-muted">{e.admissionNumber}</span>
                    </td>
                    {group.entries.some((entry) => entry.from.sectionCount > 1) && <td className="hidden px-4 py-2.5 text-foreground-muted sm:table-cell">{e.from.sectionName ?? "-"}</td>}
                    <td className="px-4 py-2.5">
                      {editable ? (
                        <Input type="number" min={0} max={100} aria-label={`${e.name}: percent`} value={percentOf(e) ?? ""} onChange={(event) => typePercent(e, event.target.value)} className="w-20" />
                      ) : (
                        <span className="font-semibold text-foreground">{e.result?.percent ?? "-"}</span>
                      )}
                      {edits[e.studentId]?.percent === undefined && e.result && e.result.failed.length > 0 && <span className="mt-1 block text-xs font-semibold text-danger">Fail: {e.result.failed.join(", ")}</span>}
                      {edits[e.studentId]?.percent === undefined && e.result?.incomplete && <span className="mt-1 block text-xs font-semibold text-warning">Marks incomplete</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      {editable ? (
                        <div role="group" aria-label={`What happens to ${e.name}`} className="inline-flex gap-0.5 rounded-lg border border-border bg-surface p-0.5">
                          {OUTCOMES.map((o) => (
                            <button
                              key={o.value}
                              type="button"
                              aria-pressed={outcome === o.value}
                              aria-label={`${e.name}: ${o.label}`}
                              onClick={() => change([{ entry: e, change: { studentId: e.studentId, outcome: o.value } }])}
                              className={cn(
                                "h-8 cursor-pointer rounded-md px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25",
                                outcome === o.value
                                  ? o.value === "leave"
                                    ? "bg-danger-soft text-danger"
                                    : "bg-primary text-primary-foreground"
                                  : "text-foreground-muted hover:bg-background hover:text-foreground"
                              )}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-sm font-semibold text-foreground">{{ promote: "Goes on", retain: "Stays", pending: "Result pending", leave: "Leaves" }[outcome]}</span>
                      )}
                    </td>
                    <td className={cn("px-4 py-2.5 font-semibold", outcome === "leave" ? "text-danger" : "text-foreground")}>{placeText(e)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </section>
      ))}

      {dialog === "approve" && <ApproveDialog promotion={promotion} startsOn={startsOn} onClose={() => setDialog(null)} />}
      {dialog === "reject" && <RejectDialog promotion={promotion} onClose={() => setDialog(null)} />}
      {dialog === "cancel" && (
        <ConfirmModal
          title="Cancel this promotion list?"
          confirmLabel="Cancel the list"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const res = await cancel(promotion.id).unwrap();
            push("success", res.message ?? "Cancelled");
          }}
        >
          <p>The list is dropped{promotion.status === "approved" ? ` and the places it made in ${promotion.toYear.name} are taken back` : ""}. No student is changed, and a new list can be made.</p>
        </ConfirmModal>
      )}
    </>
  );
}
