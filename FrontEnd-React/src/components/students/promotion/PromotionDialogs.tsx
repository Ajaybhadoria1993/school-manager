import { useState } from "react";
import { CheckCheck, GraduationCap, Undo2 } from "lucide-react";
import { Button } from "@heroui/react";
import { useGuardedSave } from "../../../hooks/useGuardedSave";
import { useApprovePromotionMutation, usePromoteClassMutation, useRejectPromotionMutation, useResolveResultMutation } from "../../../redux/api/studentsApi";
import type { OwingStudent, PendingResult, Promotion } from "../../../types";
import { formatDay } from "../../../utils/academicYear";
import { plural } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { rupees } from "../../../utils/fees";
import { cn } from "../../../utils/helpers";
import { mayGoOn, oddMoves, seatsToGrow } from "../../../utils/promotion";
import { namesPreview } from "../../../utils/students";
import { useSave } from "../../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../../ui/AppModal";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { useToast } from "../../ui/toast-context";
import { HeldBox } from "./HeldBox";

/**
 * Students who leave with fees due are named by the server (409 FEES_DUE), and the school admin says why they may, one reason for all of
 * them. `wrap` does what was asked and keeps who owes; `ready` is false (and says so in the box) while the reason is missing.
 */
function useDues() {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const [owing, setOwing] = useState<OwingStudent[]>([]);
  const duesReason = reason.trim();
  return {
    owing,
    body: owing.length > 0 ? { duesReason } : {},
    /** Other students leave than before: who of them owes is asked again. */
    forget: () => setOwing([]),
    ready() {
      const ok = owing.length === 0 || duesReason.length >= 3;
      setMissing(!ok);
      return ok;
    },
    async wrap(action: () => Promise<void>) {
      try {
        await action();
      } catch (err) {
        const said = getApiError(err);
        if (said?.code === "FEES_DUE" && Array.isArray(said.details)) setOwing(said.details as OwingStudent[]);
        throw err;
      }
    },
    box: { owing, reason, setReason, missing: missing && duesReason.length < 3 },
  };
}

function DuesBox({ owing, reason, setReason, missing, hint }: ReturnType<typeof useDues>["box"] & { hint: string }) {
  if (owing.length === 0) return null;
  const total = Math.round(owing.reduce((sum, o) => sum + o.due, 0) * 100) / 100;
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-danger">
        {plural(owing.length, "student")} {owing.length === 1 ? "is" : "are"} leaving with fees due: {rupees(total)}
      </p>
      <ul aria-label="Fees due" className="max-h-48 divide-y divide-surface-muted overflow-y-auto text-sm">
        {owing.map((o) => (
          <li key={o.studentId} className="flex items-center justify-between gap-3 py-2">
            <span className="font-semibold">{o.name}</span>
            <span className="font-bold tabular-nums text-danger">{rupees(o.due)}</span>
          </li>
        ))}
      </ul>
      <Field id="dues-reason" label="Reason for letting them leave" hint={hint} error={missing ? "Say why they leave with fees due" : undefined}>
        <Input id="dues-reason" value={reason} maxLength={200} autoComplete="off" onChange={(e) => setReason(e.target.value)} />
      </Field>
    </div>
  );
}

/**
 * Students who waited in the last class have passed (one, or everyone of the class): asked first, since they leave the school. They become
 * inactive ("Passed out after 2026-2027") with their records kept. `held`: those of the class who are held back, unless they are taken along.
 */
export function PassOutDialog({ students: now, held: back = [], whole, percent, onClose }: { students: PendingResult[]; held?: PendingResult[]; whole: boolean; percent?: number; onClose: () => void }) {
  // As it was when the window was opened: the class on the page empties while they leave.
  const [{ going, held }] = useState({ going: now, held: back });
  const [taken, setTaken] = useState(false);
  const students = taken ? [...going, ...held] : going;
  const [resolve] = useResolveResultMutation();
  const [promote] = usePromoteClassMutation();
  const { push } = useToast();
  const { busy, error, run, clearError } = useSave(onClose);
  const dues = useDues();
  const { className, classId, batchId, studentId } = [...going, ...held][0];
  const { guard, message: nobody } = useGuardedSave(students.length === 0 ? "Everyone here is held back. Tick the box if they passed too." : null, "pass-out-problem");

  function send() {
    if (!dues.ready()) return clearError();
    void run(() =>
      dues.wrap(async () => {
        const res = whole
          ? await promote({ classId, passedOut: true, ...(taken ? { withHeld: true } : {}), ...dues.body }).unwrap()
          : await resolve({ batchId, studentId, passed: true, passedOut: true, ...(percent === undefined ? {} : { percent }), ...dues.body }).unwrap();
        push("success", res.message ?? "Saved");
      })
    );
  }

  return (
    <AppModal
      title={whole ? `All of ${className} passed?` : `${going[0].name} passed ${className}?`}
      icon={GraduationCap}
      tone="primary"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" isPending={busy} onPress={guard(send)}>
            {whole ? "All passed" : "Passed"}
          </Button>
        </>
      }
    >
      {students.length > 0 && (
        <div className="space-y-2 text-sm text-foreground-muted">
          <p>
            {className} is the last class, so {whole ? <strong className="text-foreground">{plural(students.length, "student")}</strong> : going[0].name} will leave the school and become inactive, marked as passed out. Their records
            are kept.
          </p>
          {whole && <p className="text-foreground">{namesPreview(students.map((x) => x.name))}.</p>}
          {whole && <p>If someone didn't pass, close this and press Stay for them first.</p>}
        </div>
      )}
      <HeldBox
        held={held}
        taken={taken}
        onTake={(on) => {
          setTaken(on);
          dues.forget();
        }}
      />
      {nobody}
      <DuesBox {...dues.box} hint="Saved on each student's record. Their fees stay due." />
      <ModalError message={error && error.code !== "FEES_DUE" ? error.message : null} />
    </AppModal>
  );
}

/**
 * The school admin promotes (a draft of their own) or approves (a list that was sent to them): the same step. It gives every student
 * who goes on a place in the next year, which they move to when that year starts (`startsOn`); the running year is not touched. Said
 * before it is done: who goes to a lower class or past one (`oddMoves`), who leaves though there is a class above theirs now, who joined and is not decided yet, which classes get more
 * seats, and who leaves with fees due (`useDues`). Only the list as it was when the window was opened is approved: when somebody changed it
 * since, the window closes and `onChanged` says so.
 */
export function ApproveDialog({ promotion: now, startsOn, onChanged, onClose }: { promotion: Promotion; startsOn: string; onChanged: (message: string) => void; onClose: () => void }) {
  const [promotion] = useState(now);
  const word = promotion.status === "draft" ? "Promote" : "Approve";
  const [approve] = useApprovePromotionMutation();
  const { push } = useToast();
  const { busy, error, run, clearError } = useSave(onClose);
  const dues = useDues();
  const above = mayGoOn(promotion);
  const undecided = promotion.entries.filter((e) => e.newcomer && e.outcome === "pending");
  const growing = seatsToGrow(promotion);
  const { promote, retain, pending, leave } = promotion.summary;
  // "4 students move up to the next class, 2 stay in the same class, 1 leaves the school": only what there is, the first with its noun.
  const doing = [
    { n: promote, one: "moves up to the next class", more: "move up to the next class" },
    { n: retain, one: "stays in the same class", more: "stay in the same class" },
    { n: leave, one: "leaves the school and becomes inactive", more: "leave the school and become inactive" },
  ].filter((x) => x.n > 0);
  const what = doing.map((x, i) => `${i === 0 ? plural(x.n, "student") : x.n} ${x.n === 1 ? x.one : x.more}`).join(", ");

  function send() {
    if (!dues.ready()) return clearError();
    void run(() =>
      dues.wrap(async () => {
        try {
          const res = await approve({ id: promotion.id, version: promotion.version, ...dues.body }).unwrap();
          push("success", res.message ?? "Promoted");
        } catch (err) {
          const said = getApiError(err);
          if (said?.code !== "PROMOTION_CHANGED") throw err;
          onChanged(said.message);
        }
      })
    );
  }

  return (
    <AppModal
      title={word === "Promote" ? "Promote the students?" : "Approve the promotion?"}
      icon={CheckCheck}
      tone="primary"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" isPending={busy} onPress={send}>
            {word}
          </Button>
        </>
      }
    >
      <div className="space-y-2 text-sm text-foreground-muted">
        {what && (
          <p>
            When {promotion.toYear.name} starts on {formatDay(startsOn)}: <strong className="text-foreground">{what}</strong>.
          </p>
        )}
        {!!pending && <p>{plural(pending, "student")} {pending === 1 ? "is" : "are"} still waiting for a result. They'll stay in their class until you promote them.</p>}
        <p>
          Nothing changes in {promotion.fromYear.name}, and you can still edit or cancel the list until {formatDay(startsOn)}.
        </p>
        {oddMoves(promotion).map((m) => (
          <p key={m.key} className={cn("font-semibold", m.why === "lower" ? "text-danger" : "text-warning")}>
            {m.text}
          </p>
        ))}
        {above.map((g) => (
          <p key={g.classId} className="font-semibold text-danger">
            {plural(g.entries.length, "student")} from {g.className} will leave, even though your school now has {g.nextName ?? "a class above it"}.
          </p>
        ))}
        {undecided.length > 0 && (
          <p className="text-foreground">
            <strong>{plural(undecided.length, "new student")}</strong>: {namesPreview(undecided.map((e) => e.name))}. Nobody has decided about them yet, so they'll stay in their class.
          </p>
        )}
        {growing.length > 0 && (
          <p className="text-foreground">
            Seats go up on {formatDay(startsOn)}: {growing.map((g) => `${g.name} from ${g.from} to ${g.to}`).join(", ")}.
          </p>
        )}
      </div>
      <DuesBox {...dues.box} hint="Saved on each student's record. Their fees stay due, and anyone who pays before then leaves without this note." />
      <ModalError message={error && error.code !== "FEES_DUE" ? error.message : null} />
    </AppModal>
  );
}

/** The school admin sends the list back to whoever made it, with a note. It becomes a draft again, and can be changed and sent again. */
export function RejectDialog({ promotion, onClose }: { promotion: Promotion; onClose: () => void }) {
  const [reject] = useRejectPromotionMutation();
  const { push } = useToast();
  const { busy, error, run } = useSave(onClose);
  const [note, setNote] = useState("");

  return (
    <AppModal
      title="Send the list back?"
      icon={Undo2}
      tone="primary"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button
            variant="primary"
            isPending={busy}
            onPress={() =>
              void run(async () => {
                const res = await reject({ id: promotion.id, ...(note.trim() ? { note: note.trim() } : {}) }).unwrap();
                push("success", res.message ?? "Sent back");
              })
            }
          >
            Send back
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">The list goes back to {promotion.createdBy.name} as a draft, so they can change it and send it again. No student has been moved.</p>
      <Field id="reject-note" label="Note" optional hint="Tell them what to change.">
        <Input id="reject-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
