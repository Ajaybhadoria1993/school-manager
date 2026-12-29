import { useMemo, useState } from "react";
import { CheckCheck, CircleAlert, ClipboardList, Hourglass, Pencil, Rocket, Save, Send, Undo2, X } from "lucide-react";
import { useGetAcademicYearsQuery } from "../../redux/api/academicsApi";
import {
  useCancelPromotionMutation,
  useCheckResultsMutation,
  useGetPromotionQuery,
  useReopenPromotionMutation,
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
import { mayApprovePromotion } from "../../utils/permissions";
import type { Promotion, PromotionChange, PromotionEntry, PromotionOutcome } from "../../types";
import { ConfirmModal } from "../../components/classes/ConfirmModal";
import { PendingResults } from "../../components/students/promotion/PendingResults";
import { changesStream, mayGoOn, oddMove, seatsToGrow, type OddMove } from "../../utils/promotion";
import { needsStream } from "../../utils/classNumber";
import { ApproveDialog, RejectDialog } from "../../components/students/promotion/PromotionDialogs";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { LeaveGuard } from "../../components/ui/LeaveGuard";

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
 *
 * 2026-12-29: where the next class is not clear (streams, a class the school does not have, a class with a name of its own) it is chosen
 * here first; a student of a stream may change it. Who joined since is on the list as New, to be decided. An approved list can be opened
 * again (Edit the list), or cancelled by whoever may approve, with everyone's decision kept, until the next year starts. Who was marked Leave because theirs was the last class
 * is pointed out when the school opens a class above it.
 */
export default function PromotionPage() {
  const user = useAppSelector((state) => state.auth.user);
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

      <PendingResults mayEnter={mayApprovePromotion(user)} />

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
        <PromotionList key={promotion.id} promotion={promotion} startsOn={coming.startDate} mayApprove={mayApprovePromotion(user)} />
      )}
    </div>
  );
}

function PromotionList({ promotion, startsOn, mayApprove }: { promotion: Promotion; startsOn: string; mayApprove: boolean }) {
  const { push } = useToast();
  const [update, { isLoading: saving }] = useUpdatePromotionMutation();
  const [submit, { isLoading: sending }] = useSubmitPromotionMutation();
  const [cancel] = useCancelPromotionMutation();
  const [edits, setEdits] = useState<Record<string, PromotionChange>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"approve" | "reject" | "cancel" | "reopen" | null>(null);
  const [reopen] = useReopenPromotionMutation();
  /** "Send all to" the same class, a lower one or one past others, asked about before it is done. */
  const [asking, setAsking] = useState<{ group: { classId: string; className: string; entries: PromotionEntry[] }; toId: string; odd: OddMove } | null>(null);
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
  const targetOf = (classId: string) => promotion.targets.find((t) => t.classId === classId);
  const isLast = (classId: string) => !!targetOf(classId)?.last;
  const choicesOf = (e: PromotionEntry) => targetOf(e.from.classId)?.choices ?? [];
  /** The class of a student who goes on: the one picked and not saved yet, else the saved one, else the one suggested ("" while the school has to choose it). */
  const classChosen = (e: PromotionEntry) => {
    const picked = edits[e.studentId]?.classId;
    if (picked) return picked;
    if (e.outcome === "promote") return e.to && !needsStream(e.to.className) ? e.to.classId : "";
    return targetOf(e.from.classId)?.nextId ?? "";
  };
  // Where the next class is not clear, the school says which one: the list cannot go on before.
  const needing = promotion.entries.filter((e) => outcomeOf(e) === "promote" && !classChosen(e) && targetOf(e.from.classId)?.nextId === null && !isLast(e.from.classId));
  const needClass = needing.length;
  const blocked = [...new Set(needing.flatMap((e) => targetOf(e.from.classId)?.blocked ?? []))];
  const needsClass = (e: PromotionEntry) => choicesOf(e).length > 0;
  const undecided = promotion.entries.filter((e) => e.newcomer && outcomeOf(e) === "pending");
  const joined = promotion.joined ?? [];
  /** Marked Leave when theirs was the last class, and there is a class above it now. */
  const goingOn = mayGoOn({ ...promotion, entries: promotion.entries.filter((e) => outcomeOf(e) === "leave" && !edits[e.studentId]) });
  const growing = promotion.status === "approved" ? seatsToGrow(promotion) : [];

  /** The percent shown for a student: the one typed and not saved yet, else the saved one. */
  const percentOf = (e: PromotionEntry) => {
    const typed = edits[e.studentId]?.percent;
    return typed !== undefined ? typed : (e.result?.percent ?? null);
  };

  /** A class picked and not saved yet stays picked while a percent is typed (the "7" of "72" is a fail for a moment). */
  const pickedFor = (e: PromotionEntry) => {
    const classId = edits[e.studentId]?.classId;
    return classId ? { classId } : {};
  };

  /** A percent typed decides: under the pass percent stays, else goes on (from the last class: leaves). */
  function typePercent(e: PromotionEntry, text: string) {
    const percent = text === "" ? null : Math.min(100, Math.max(0, Number(text)));
    const outcome: PromotionOutcome = percent === null ? e.outcome : percent < passPercent ? "retain" : isLast(e.from.classId) ? "leave" : "promote";
    change([{ entry: e, change: { studentId: e.studentId, outcome, percent, ...pickedFor(e) } }]);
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

  function sendAll(group: { classId: string; className: string; entries: PromotionEntry[] }, classId: string) {
    const odd = oddMove(promotion.targets, group.classId, classId);
    if (odd) setAsking({ group, toId: classId, odd });
    else change(group.entries.map((entry) => ({ entry, change: { studentId: entry.studentId, outcome: "promote", classId } })));
  }

  /** The classes to choose from, and the class chosen when it is another one ("Send all to..."). */
  const streamOptions = (e: PromotionEntry) => {
    const chosen = classChosen(e);
    const options = choicesOf(e).map((c) => ({ value: c.classId, label: c.className }));
    return !chosen || options.some((o) => o.value === chosen) ? options : [...options, { value: chosen, label: targetName(chosen) }];
  };

  const placeText = (e: PromotionEntry) => {
    const c = edits[e.studentId];
    const outcome = outcomeOf(e);
    if (outcome === "leave") return "Leaves the school";
    if (outcome === "retain") return `Stays in ${e.from.className}`;
    if (outcome === "pending") return `Stays in ${e.from.className} until ${e.newcomer ? "you decide" : "the result"}`;
    if (c && (c.classId || e.outcome !== "promote")) return c.classId ? `${targetName(c.classId)}${targetSplit(c.classId) ? " (section set on save)" : ""}` : "The next class (set on save)";
    return e.to ? sectionedName(e.to.className, e.to.sectionName, e.to.sectionCount) : "Not chosen";
  };

  async function save() {
    setProblem(null);
    try {
      // The class is only for a student who goes on.
      const entries = Object.values(edits).map(({ classId, ...rest }) => (classId && rest.outcome === "promote" ? { ...rest, classId } : rest));
      const res = await update({ id: promotion.id, entries }).unwrap();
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
            itself; those who leave become inactive then. Every class keeps its class teacher, who can be changed on the class's page after that.
          </p>
        )}
        {promotion.status === "approved" && promotion.dues && (
          <p className="text-sm text-foreground-muted">
            {plural(promotion.dues.students, "student")} may leave with fees due: {promotion.dues.reason} ({promotion.dues.by})
          </p>
        )}
        {growing.length > 0 && (
          <p className="text-sm text-foreground-muted">
            More seats on {formatDay(startsOn)}: {growing.map((g) => `${g.name} from ${g.from} to ${g.to}`).join(", ")}.
          </p>
        )}
        {joined.length > 0 && (
          <p className="flex items-start gap-2 rounded-xl bg-warning-soft/60 px-4 py-3 text-sm text-foreground">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>
              {plural(joined.length, "student")} joined after the approval: {joined.map((j) => `${j.name} (${j.className})`).join(", ")}. They stay in their class
              {mayApprove ? ", unless you edit the list and promote it again." : "."}
            </span>
          </p>
        )}
        {problem && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {problem}
          </p>
        )}

        {needClass > 0 && promotion.status !== "approved" && (
          <p className="flex items-start gap-2 rounded-xl bg-warning-soft/60 px-4 py-3 text-sm text-foreground">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            {needClass === 1 ? "1 student needs" : `${needClass} students need`} a class for {promotion.toYear.name}.{" "}
            {blocked.length > 0 ? `${blocked.join(" ")} Or mark these students Pending for now.` : editable ? "Choose it beside their name, or for the whole class with Send all to." : "Send the list back to choose it."}
          </p>
        )}
        {goingOn.map((g) => (
          <div key={g.classId} role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-warning-soft/60 px-4 py-3 text-sm text-foreground">
            <CircleAlert className="size-4 shrink-0 text-warning" aria-hidden />
            <span className="min-w-60 flex-1">
              The school has {g.nextName ?? "a class above " + g.className} now, but {plural(g.entries.length, "student")} of {g.className} {g.entries.length === 1 ? "is" : "are"} still marked Leave, because {g.className} was the last class when the list was made.
              {editable || !mayApprove ? "" : promotion.status === "submitted" ? " Send the list back to change it." : " Edit the list to send them up."}
            </span>
            {editable && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => change(g.entries.map((entry) => ({ entry, change: { studentId: entry.studentId, outcome: "promote", ...(g.nextId ? { classId: g.nextId } : {}) } })))}
              >
                {g.nextName ? `Send them to ${g.nextName}` : "Send them up"}
              </Button>
            )}
          </div>
        ))}
        {undecided.length > 0 && promotion.status !== "approved" && (
          <p className="flex items-start gap-2 rounded-xl bg-warning-soft/60 px-4 py-3 text-sm text-foreground">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>
              {plural(undecided.length, "student")} joined after the list was made: {undecided.map((e) => e.name).join(", ")}. {editable ? "Choose Promote or Stay for each." : "Nothing is decided for them yet."}
            </span>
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
                <Button disabled={changed > 0 || saving || needClass > 0} onClick={() => setDialog("approve")} title={changed > 0 ? "Save your changes first" : needClass > 0 ? "Choose a class for every student first" : undefined}>
                  <CheckCheck className="size-4" aria-hidden />
                  Promote
                </Button>
              ) : (
                <Button disabled={changed > 0 || saving || needClass > 0} loading={sending} onClick={() => void send()} title={changed > 0 ? "Save your changes first" : needClass > 0 ? "Choose a class for every student first" : undefined}>
                  <Send className="size-4" aria-hidden />
                  Send for approval
                </Button>
              )}
            </>
          )}
          {promotion.status === "submitted" && mayApprove && (
            <>
              <Button disabled={needClass > 0} onClick={() => setDialog("approve")}>
                <CheckCheck className="size-4" aria-hidden />
                Approve
              </Button>
              <Button variant="outline" onClick={() => setDialog("reject")}>
                <Undo2 className="size-4" aria-hidden />
                Send back
              </Button>
            </>
          )}
          {promotion.status === "approved" && mayApprove && (
            <Button variant="outline" onClick={() => setDialog("reopen")}>
              <Pencil className="size-4" aria-hidden />
              Edit the list
            </Button>
          )}
          {/* An approved list is the approver's decision: only they take it back. */}
          {(promotion.status !== "approved" || mayApprove) && (
            <Button variant="ghost" className="ml-auto text-danger hover:bg-danger-soft hover:text-danger" onClick={() => setDialog("cancel")}>
              Cancel the list
            </Button>
          )}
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
                    options={promotion.targets.filter((t) => !needsStream(t.className)).map((t) => ({ value: t.classId, label: t.className }))}
                    onChange={(classId) => sendAll(group, classId)}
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
          {/* Fixed widths: a column that grew with its words would move the buttons from under the pointer. */}
          <table className="w-full min-w-[52rem] table-fixed border-collapse text-sm" aria-label={`Students of ${group.className}`}>
            <thead>
              <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wider text-foreground-muted">
                <th scope="col" className="px-4 py-2">
                  Student
                </th>
                {/* A class with one section is just the class: no Section column. */}
                {group.entries.some((entry) => entry.from.sectionCount > 1) && (
                  <th scope="col" className="hidden w-28 px-4 py-2 sm:table-cell">
                    Section
                  </th>
                )}
                <th scope="col" className="w-36 px-4 py-2">
                  Result %
                </th>
                <th scope="col" className="w-[19.5rem] px-4 py-2">
                  What happens
                </th>
                <th scope="col" className="w-60 px-4 py-2">
                  In {promotion.toYear.name}
                </th>
              </tr>
            </thead>
            <tbody>
              {group.entries.map((e) => {
                const outcome = outcomeOf(e);
                const odd = outcome === "promote" ? oddMove(promotion.targets, e.from.classId, classChosen(e)) : null;
                return (
                  <tr key={e.studentId} className={cn("border-t border-surface-muted", edits[e.studentId] && "bg-warning-soft/40")}>
                    <td className="px-4 py-2.5">
                      <span className="block font-semibold text-foreground">
                        {e.name}
                        {e.newcomer && <span className="ml-2 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-bold text-warning">New</span>}
                      </span>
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
                              disabled={o.value === "promote" && outcome !== "promote" && e.outcome !== "promote" && isLast(e.from.classId)}
                              title={o.value === "promote" && isLast(e.from.classId) ? `${e.from.className} is the last class` : undefined}
                              onClick={() => change([{ entry: e, change: { studentId: e.studentId, outcome: o.value, ...(needsClass(e) ? pickedFor(e) : {}) } }])}
                              className={cn(
                                "h-8 cursor-pointer rounded-md disabled:cursor-not-allowed disabled:opacity-40 px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25",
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
                    <td className={cn("px-4 py-2.5 font-semibold", outcome === "leave" ? "text-danger" : "text-foreground")}>
                      {editable && outcome === "promote" && needsClass(e) ? (
                        <div className="w-52">
                          <Select
                            id={`stream-${e.studentId}`}
                            aria-label={`${e.name}: goes to`}
                            value={classChosen(e)}
                            placeholder="Choose the class"
                            options={streamOptions(e)}
                            onChange={(classId) => change([{ entry: e, change: { studentId: e.studentId, outcome: "promote", classId } }])}
                          />
                        </div>
                      ) : (
                        placeText(e)
                      )}
                      {outcome === "promote" && changesStream(e, targetName(classChosen(e))) && <span className="mt-1 block text-xs font-bold text-warning">Stream change</span>}
                      {odd && <span className={cn("mt-1 block text-xs font-bold", odd.why === "lower" ? "text-danger" : "text-warning")}>{odd.why === "lower" ? "Lower class" : odd.why === "same" ? "Same class" : `Skips ${odd.skipped.join(", ")}`}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </section>
      ))}

      <LeaveGuard when={changed > 0} />
      {dialog === "approve" && <ApproveDialog promotion={promotion} startsOn={startsOn} onClose={() => setDialog(null)} />}
      {dialog === "reject" && <RejectDialog promotion={promotion} onClose={() => setDialog(null)} />}
      {asking && (
        <ConfirmModal
          title={
            asking.odd.why === "same"
              ? `Keep all of ${asking.group.className} in the same class?`
              : asking.odd.why === "lower"
                ? `Send ${asking.group.className} down to ${targetName(asking.toId)}?`
                : `Skip ${asking.odd.skipped.join(", ")}?`
          }
          confirmLabel={asking.odd.why === "same" ? "All stay" : asking.odd.why === "lower" ? "Send them down" : `Send them to ${targetName(asking.toId)}`}
          icon={CircleAlert}
          tone={asking.odd.why === "lower" ? "danger" : "primary"}
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            const to = asking.odd.why === "same" ? { outcome: "retain" as const } : { outcome: "promote" as const, classId: asking.toId };
            change(asking.group.entries.map((entry) => ({ entry, change: { studentId: entry.studentId, ...to } })));
          }}
        >
          <p>
            {asking.odd.why === "same"
              ? `${plural(asking.group.entries.length, "student")} will be marked Stay, not promoted.`
              : asking.odd.why === "skips"
                ? `${plural(asking.group.entries.length, "student")} of ${asking.group.className} would go straight to ${targetName(asking.toId)} without studying in ${asking.odd.skipped.join(", ")}.`
                : `${targetName(asking.toId)} is below ${asking.group.className}. ${plural(asking.group.entries.length, "student")} would go to a lower class.`}
          </p>
        </ConfirmModal>
      )}
      {dialog === "reopen" && (
        <ConfirmModal
          title="Edit the approved list?"
          confirmLabel="Edit the list"
          icon={Pencil}
          tone="primary"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const res = await reopen(promotion.id).unwrap();
            push("success", res.message ?? "The list can be changed again");
          }}
        >
          <p>The list becomes a draft again. What is decided for each student is kept.</p>
          <p>
            <strong className="text-foreground">Promote it again before {formatDay(startsOn)}</strong>, or nobody is promoted when {promotion.toYear.name} starts.
          </p>
        </ConfirmModal>
      )}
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
