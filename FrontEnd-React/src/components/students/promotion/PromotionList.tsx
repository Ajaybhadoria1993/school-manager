import { useState } from "react";
import { CheckCheck, CircleAlert, Pencil, Save, Send, Undo2, X } from "lucide-react";
import {
  useCancelPromotionMutation,
  useCheckResultsMutation,
  useReopenPromotionMutation,
  useSubmitPromotionMutation,
  useTakeBackPromotionMutation,
  useUpdatePromotionMutation,
} from "../../../redux/api/studentsApi";
import type { Promotion, PromotionEntry, PromotionOutcome, ResultRuleInput } from "../../../types";
import { formatDay } from "../../../utils/academicYear";
import { plural } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { cn } from "../../../utils/helpers";
import { noStayChoices, oddMove, toLookAt } from "../../../utils/promotion";
import { istDay } from "../../../utils/students";
import { ConfirmModal } from "../../classes/ConfirmModal";
import { Button, quietButtonClass } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { LeaveGuard } from "../../ui/LeaveGuard";
import { Notice } from "../../ui/Notice";
import { useToast } from "../../ui/toast-context";
import { AllDialog, type AllAsked } from "./AllDialog";
import { ExcelButton } from "./ExcelButton";
import { ListNotices } from "./ListNotices";
import { ListStudents } from "./ListStudents";
import { NextClasses } from "./NextClasses";
import { PlaceDialog } from "./PlaceDialog";
import type { ClassGroup } from "./PromotionClass";
import { ApproveDialog, RejectDialog } from "./PromotionDialogs";
import { PromotionSteps } from "./PromotionSteps";
import { ResultRule } from "./ResultRule";
import { useFinder } from "./useFinder";
import { usePromotionEdits } from "./usePromotionEdits";

const STATUS: Record<string, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-surface-muted text-foreground-muted" },
  submitted: { label: "Waiting for approval", className: "bg-warning-soft text-warning" },
  approved: { label: "Approved", className: "bg-success-soft text-success" },
};

const STUDENTS = "promotion-students";

/** The words of a button; on a phone without `more`, so that the buttons under the list fit in two lines. */
const Short = ({ children, more, after = "" }: { children: string; more: string; after?: string }) => (
  <span>
    {children} <span className="max-sm:hidden">{more}</span>
    {after}
  </span>
);

/**
 * The open list of who goes where when the running year ends: a draft is changed here (one student, a whole class, by result) and kept
 * with Save changes, one request with only what changed; then the school admin promotes in one step, or whoever prepares it sends it to them. A step
 * pressed before Save saves first, so nothing on the screen is left out of it. The list is one piece, so every action answers with the
 * whole list. What somebody else changes meanwhile shows by itself, under one's own changes.
 */
export function PromotionList({ promotion, startsOn, mayApprove }: { promotion: Promotion; startsOn: string; mayApprove: boolean }) {
  const { push } = useToast();
  const editable = promotion.status === "draft";
  const editor = usePromotionEdits(promotion, editable);
  const { changed, outcomeOf } = editor;
  const [update, { isLoading: saving }] = useUpdatePromotionMutation();
  const [checkResults, { isLoading: checking }] = useCheckResultsMutation();
  const [submit, { isLoading: sending }] = useSubmitPromotionMutation();
  const [takeBack, { isLoading: takingBack }] = useTakeBackPromotionMutation();
  const [cancel] = useCancelPromotionMutation();
  const [reopen] = useReopenPromotionMutation();
  const [problem, setProblem] = useState<string | null>(null);
  /** The next step was pressed while students still need a class: said until every one has it. */
  const [early, setEarly] = useState(false);
  const [dialog, setDialog] = useState<"reject" | "cancel" | "reopen" | null>(null);
  /** The list the school admin is asked about, as it was saved. */
  const [approving, setApproving] = useState<Promotion | null>(null);
  const [asking, setAsking] = useState<AllAsked | null>(null);
  const [placing, setPlacing] = useState<PromotionEntry | null>(null);
  /** The results were read a moment ago and these many students, decided by hand, were left as they are. */
  const [left, setLeft] = useState<{ count: number; rule: ResultRuleInput } | null>(null);
  const finder = useFinder();

  const { entries, targets, fromYear, toYear } = promotion;
  const count = (outcome: PromotionOutcome) => entries.filter((e) => outcomeOf(e) === outcome).length;
  const counts = { promote: count("promote"), retain: count("retain"), pending: count("pending"), leave: count("leave") };
  const look = toLookAt(promotion, editor);
  /** Shows only those who need a look, and goes there: the bar with the buttons is in sight from the top of the page. */
  const showLook = () => {
    finder.find({ search: "", show: "look" });
    // `?.()`: not every browser stand-in (the tests') has it.
    document.getElementById(STUDENTS)?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  };

  /** One press, with what the server says about it. */
  async function press(action: () => Promise<{ message?: string }>, failed: string) {
    setProblem(null);
    try {
      const res = await action();
      push("success", res.message ?? "Saved");
    } catch (err) {
      setProblem(getApiError(err)?.message ?? failed);
    }
  }

  const saveChanges = () => editor.save((list) => update({ id: promotion.id, entries: list }).unwrap());
  const save = () => press(saveChanges, "Could not save the changes. Please try again.");

  /** The next step, with the list as it is on the screen: what is not saved yet is saved first. */
  async function withSaved(next: (list: Promotion) => unknown) {
    let list = promotion;
    setProblem(null);
    if (changed > 0) {
      try {
        list = (await saveChanges()).data;
      } catch (err) {
        return setProblem(getApiError(err)?.message ?? "Could not save the changes. Please try again.");
      }
    }
    await next(list);
  }

  const check = (rule: ResultRuleInput & { all?: boolean }) =>
    withSaved((list) =>
      press(async () => {
        setLeft(null);
        const res = await checkResults({ id: list.id, ...rule }).unwrap();
        const kept = res.data.kept ?? 0;
        if (kept > 0) setLeft({ count: kept, rule: { examId: rule.examId, passPercent: rule.passPercent } });
        return res;
      }, "Could not read the results. Please try again.")
    );
  const send = () => withSaved((list) => press(() => submit({ id: list.id, version: list.version }).unwrap(), "Could not send the list. Please try again."));

  /** Nobody goes on without a class: pressed too early, those students are shown. */
  const missing = look.needing.length;
  function ready(): boolean {
    setProblem(null);
    setEarly(missing > 0);
    if (missing > 0) showLook();
    return missing === 0;
  }
  const wrong = early && missing > 0 ? `${missing === 1 ? "1 student needs" : `${missing} students need`} a class for ${toYear.name} first. They're listed above.` : problem;

  /** What an earlier press said goes with the next one. */
  function ask(what: "reject" | "cancel" | "reopen") {
    setProblem(null);
    setDialog(what);
  }
  function discard() {
    setProblem(null);
    editor.discard();
  }

  /** A press on a whole class. What is easily regretted is asked about first: an odd class, or students who are marked differently. */
  function onAll(group: ClassGroup, outcome: PromotionOutcome, classId?: string) {
    const from = targets.find((t) => t.classId === group.classId);
    const odd = classId ? oddMove(targets, group.classId, classId) : null;
    const to = targets.find((t) => t.classId === classId) ?? null;
    const wants = odd?.why === "same" ? "retain" : outcome;
    const usual = from?.last ? "leave" : "promote";
    const marked = group.entries.filter((e) => {
      const now = outcomeOf(e);
      const own = editor.classOf(e);
      // Goes on already, but to a class chosen for this one student.
      if (now === "promote" && wants === "promote") return own !== "" && own !== classId && own !== from?.nextId;
      return now !== wants && now !== usual;
    });
    const all: AllAsked = { className: group.className, entries: group.entries, outcome: wants, to, odd, marked };
    if (odd || (marked.length > 0 && marked.length < group.entries.length)) setAsking(all);
    else changeAll(all, group.entries);
  }
  const changeAll = ({ outcome, to }: AllAsked, list: PromotionEntry[]) => editor.change(list.map((e) => ({ studentId: e.studentId, outcome, ...(outcome === "promote" && to ? { classId: to.classId } : {}) })));

  const status = STATUS[promotion.status] ?? STATUS.draft;
  const exam = promotion.resultExam?.id ?? null;
  const passPercent = promotion.passPercent ?? 33;
  const noStay = promotion.noStayUpTo?.classId ?? null;
  // An approved list is the approver's decision: only they take it back.
  const mayAct = promotion.status !== "approved" || mayApprove;

  return (
    <>
      <PromotionSteps status={promotion.status} startsOn={startsOn} mayApprove={mayApprove} />

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className={cn("rounded-full px-3 py-1 text-xs font-bold", status.className)}>{status.label}</span>
          <p className="text-sm font-semibold text-foreground" aria-live="polite">
            {plural(promotion.summary.total, "student")}: {counts.promote} moving up · {counts.retain} staying{counts.pending > 0 ? ` · ${counts.pending} result pending` : ""} · {counts.leave} leaving
          </p>
          <p className="text-xs text-foreground-muted">
            Made by {promotion.createdBy.name} on {formatDay(istDay(promotion.createdAt))}
          </p>
          <ExcelButton list={promotion} hold={changed > 0 ? "Save your changes first. The file uses the saved list." : undefined} className="ml-auto" />
        </div>
        <ListNotices promotion={promotion} look={look} startsOn={startsOn} mayApprove={mayApprove} onLook={showLook} onChange={editor.change} />
        {left && editable && (
          <Notice
            role="status"
            icon={CircleAlert}
            action={
              <button type="button" className={quietButtonClass} disabled={checking || saving} onClick={() => void check({ ...left.rule, all: true })}>
                Use their results too
              </button>
            }
          >
            {plural(left.count, "student")} marked by hand {left.count === 1 ? "was" : "were"} left unchanged, though the result says otherwise.
          </Notice>
        )}
        {editable && (
          <div className="border-t border-surface-muted pt-4">
            <ResultRule
              key={`${exam}:${passPercent}:${noStay}`}
              id="result"
              exams={promotion.exams ?? []}
              saved={{ examId: exam, typed: entries.some((e) => e.result?.from === "manual"), passPercent, noStayUpTo: noStay }}
              classes={noStayChoices(targets)}
              hold={saving}
              busy={checking}
              onCheck={(rule) => void check(rule)}
            />
          </div>
        )}
      </Card>

      <NextClasses promotion={promotion} editable={editable} unsaved={changed > 0} />

      <ListStudents id={STUDENTS} promotion={promotion} finder={finder} look={look.ids} editing={editable ? { editor, onAll, onPlace: setPlacing } : undefined} />

      {mayAct && (
        <div className="sticky bottom-4 z-20 space-y-3 rounded-2xl border border-border bg-surface/95 p-3 shadow-card backdrop-blur">
          {wrong && (
            <Notice tone="danger" role="alert" icon={CircleAlert}>
              {wrong}
            </Notice>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" className="mr-auto text-danger hover:bg-danger-soft hover:text-danger" onClick={() => ask("cancel")}>
              Cancel the list
            </Button>
            {editable && (
              <>
                {changed > 0 && (
                  <Button variant="ghost" onClick={discard} disabled={saving}>
                    <X className="size-4" aria-hidden />
                    <Short more="changes">Discard</Short>
                  </Button>
                )}
                {/* On a phone there is no room for a button with nothing to do. */}
                <Button variant="outline" className={changed === 0 ? "max-sm:hidden" : undefined} disabled={changed === 0} loading={saving} onClick={() => void save()}>
                  <Save className="size-4" aria-hidden />
                  <Short more="changes" after={changed > 0 ? ` (${changed})` : ""}>
                    Save
                  </Short>
                </Button>
                {mayApprove ? (
                  <Button disabled={saving} onClick={() => ready() && void withSaved(setApproving)}>
                    <CheckCheck className="size-4" aria-hidden />
                    {changed > 0 ? "Save and promote" : "Promote"}
                  </Button>
                ) : (
                  <Button disabled={saving} loading={sending} onClick={() => ready() && void send()}>
                    <Send className="size-4" aria-hidden />
                    <Short more="for approval">{changed > 0 ? "Save and send" : "Send"}</Short>
                  </Button>
                )}
              </>
            )}
            {promotion.status === "submitted" &&
              (mayApprove ? (
                <>
                  <Button variant="outline" onClick={() => ask("reject")}>
                    <Undo2 className="size-4" aria-hidden />
                    Send back
                  </Button>
                  <Button onClick={() => ready() && void withSaved(setApproving)}>
                    <CheckCheck className="size-4" aria-hidden />
                    Approve
                  </Button>
                </>
              ) : (
                <Button variant="outline" loading={takingBack} onClick={() => void press(() => takeBack(promotion.id).unwrap(), "Could not take the list back. Please try again.")}>
                  <Undo2 className="size-4" aria-hidden />
                  Take the list back
                </Button>
              ))}
            {promotion.status === "approved" && (
              <Button variant="outline" onClick={() => ask("reopen")}>
                <Pencil className="size-4" aria-hidden />
                Edit the list
              </Button>
            )}
          </div>
        </div>
      )}

      <LeaveGuard when={changed > 0} />
      {asking && <AllDialog asked={asking} onDo={(list) => changeAll(asking, list)} onClose={() => setAsking(null)} />}
      {placing && <PlaceDialog promotion={promotion} entry={placing} editor={editor} onClose={() => setPlacing(null)} />}
      {approving && (
        <ApproveDialog
          promotion={approving}
          startsOn={startsOn}
          onChanged={(message) => {
            setApproving(null);
            setProblem(message);
          }}
          onClose={() => setApproving(null)}
        />
      )}
      {dialog === "reject" && <RejectDialog promotion={promotion} onClose={() => setDialog(null)} />}
      {dialog === "reopen" && (
        <ConfirmModal
          title="Edit the approved list?"
          confirmLabel="Edit the list"
          icon={Pencil}
          tone="primary"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const res = await reopen(promotion.id).unwrap();
            push("success", res.message ?? "You can edit the list now");
          }}
        >
          <p>The list goes back to a draft. Everything you've decided so far is kept.</p>
          <p>
            <strong className="text-foreground">Promote it again before {formatDay(startsOn)}</strong>, or nobody will be promoted when {toYear.name} starts.
          </p>
        </ConfirmModal>
      )}
      {dialog === "cancel" && (
        <ConfirmModal
          title="Cancel this promotion list?"
          confirmLabel="Cancel the list"
          closeLabel="Keep the list"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const res = await cancel(promotion.id).unwrap();
            push("success", res.message ?? "Cancelled");
          }}
        >
          <p>
            This removes the list{promotion.status === "approved" ? `, and everyone's place in ${toYear.name} with it` : ""}. Nothing changes for your students in {fromYear.name}, and you can make a new list any time.
          </p>
          <p>Cancelled it by mistake? You can open it again from Earlier lists until you make a new one.</p>
        </ConfirmModal>
      )}
    </>
  );
}
