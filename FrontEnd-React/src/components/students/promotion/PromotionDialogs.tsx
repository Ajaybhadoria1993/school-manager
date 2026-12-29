import { useState } from "react";
import { CheckCheck, GraduationCap, Undo2 } from "lucide-react";
import { Button } from "@heroui/react";
import { useApprovePromotionMutation, usePromoteClassMutation, useRejectPromotionMutation, useResolveResultMutation } from "../../../redux/api/studentsApi";
import type { OwingStudent, PendingResult, Promotion } from "../../../types";
import { formatDay } from "../../../utils/academicYear";
import { plural } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { rupees } from "../../../utils/fees";
import { cn } from "../../../utils/helpers";
import { mayGoOn, oddMoves, seatsToGrow } from "../../../utils/promotion";
import { useSave } from "../../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../../ui/AppModal";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { useToast } from "../../ui/toast-context";

/** The most names said in one line; the rest are counted. */
const NAMED = 5;
const namesOf = (names: string[]) => `${names.slice(0, NAMED).join(", ")}${names.length > NAMED ? ` and ${names.length - NAMED} more` : ""}`;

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
      <Field id="dues-reason" label="Why they may leave without paying" hint={hint} error={missing ? "Say why they leave with fees due" : undefined}>
        <Input id="dues-reason" value={reason} maxLength={200} autoComplete="off" onChange={(e) => setReason(e.target.value)} />
      </Field>
    </div>
  );
}

/**
 * Students who waited in the last class have passed (one, or everyone of the class): asked first, since they leave the school. They become
 * inactive ("Passed out after 2026-2027") with their records kept.
 */
export function PassOutDialog({ students, whole, percent, onClose }: { students: PendingResult[]; whole: boolean; percent?: number; onClose: () => void }) {
  const [resolve] = useResolveResultMutation();
  const [promote] = usePromoteClassMutation();
  const { push } = useToast();
  const { busy, error, run, clearError } = useSave(onClose);
  const dues = useDues();
  const { className, classId, batchId, studentId } = students[0];

  function send() {
    if (!dues.ready()) return clearError();
    void run(() =>
      dues.wrap(async () => {
        const res = whole
          ? await promote({ classId, passedOut: true, ...dues.body }).unwrap()
          : await resolve({ batchId, studentId, passed: true, passedOut: true, ...(percent === undefined ? {} : { percent }), ...dues.body }).unwrap();
        push("success", res.message ?? "Saved");
      })
    );
  }

  return (
    <AppModal
      title={whole ? `All of ${className} passed?` : `${students[0].name} passed ${className}?`}
      icon={GraduationCap}
      tone="primary"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" isPending={busy} onPress={send}>
            {whole ? "All passed" : "Passed"}
          </Button>
        </>
      }
    >
      <div className="space-y-2 text-sm text-foreground-muted">
        <p>
          {className} is the last class, so {whole ? <strong className="text-foreground">{plural(students.length, "student")}</strong> : students[0].name} {whole && students.length > 1 ? "leave" : "leaves"} the school and
          {whole && students.length > 1 ? " become" : " becomes"} inactive, marked passed out. The records are kept.
        </p>
        {whole && <p className="text-foreground">{namesOf(students.map((x) => x.name))}.</p>}
        {whole && <p>Did somebody not pass? Close this and press Stay for them first.</p>}
      </div>
      <DuesBox {...dues.box} hint="Kept on each student's record. The fees stay due." />
      <ModalError message={error && error.code !== "FEES_DUE" ? error.message : null} />
    </AppModal>
  );
}

/**
 * The school admin promotes (a draft of their own) or approves (a list that was sent to them): the same step. It gives every student
 * who goes on a place in the next year, which they move to when that year starts (`startsOn`); the running year is not touched. Said
 * before it is done: who goes to a lower class or past one (`oddMoves`), who leaves though there is a class above theirs now, who joined and is not decided yet, which classes get more
 * seats, and who leaves with fees due (`useDues`).
 */
export function ApproveDialog({ promotion, startsOn, onClose }: { promotion: Promotion; startsOn: string; onClose: () => void }) {
  const word = promotion.status === "draft" ? "Promote" : "Approve";
  const [approve] = useApprovePromotionMutation();
  const { push } = useToast();
  const { busy, error, run, clearError } = useSave(onClose);
  const dues = useDues();
  const above = mayGoOn(promotion);
  const undecided = promotion.entries.filter((e) => e.newcomer && e.outcome === "pending");
  const growing = seatsToGrow(promotion);
  const { promote, retain, pending, leave } = promotion.summary;
  const placed = promote + retain + (pending ?? 0);

  function send() {
    if (!dues.ready()) return clearError();
    void run(() =>
      dues.wrap(async () => {
        const res = await approve({ id: promotion.id, ...dues.body }).unwrap();
        push("success", res.message ?? "Promoted");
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
        <p>
          {plural(placed, "student")} {placed === 1 ? "gets" : "get"} a place in {promotion.toYear.name}, in the class and section on the list, from {formatDay(startsOn)}.{" "}
          {leave > 0 ? `${plural(leave, "student")} ${leave === 1 ? "leaves and becomes" : "leave and become"} inactive then. ` : ""}
          {promotion.fromYear.name} is not changed.
        </p>
        <p>You can still edit or cancel the list until {formatDay(startsOn)}.</p>
        {oddMoves(promotion).map((m) => (
          <p key={m.key} className={cn("font-semibold", m.why === "lower" ? "text-danger" : "text-warning")}>
            {m.text}
          </p>
        ))}
        {above.map((g) => (
          <p key={g.classId} className="font-semibold text-danger">
            {plural(g.entries.length, "student")} of {g.className} will leave, though the school has {g.nextName ?? "a class above it"} now.
          </p>
        ))}
        {undecided.length > 0 && (
          <p className="text-foreground">
            <strong>{plural(undecided.length, "new student")}</strong>: {namesOf(undecided.map((e) => e.name))}. Nothing is decided for them yet, so they stay in their class.
          </p>
        )}
        {growing.length > 0 && (
          <p className="text-foreground">
            More seats on {formatDay(startsOn)}: {growing.map((g) => `${g.name} from ${g.from} to ${g.to}`).join(", ")}.
          </p>
        )}
      </div>
      <DuesBox {...dues.box} hint="Kept on each student's record. The fees stay due; who pays before then leaves without this note." />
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
      <p className="text-sm text-foreground-muted">The list goes back to {promotion.createdBy.name} as a draft, to be changed and sent again. Nothing has been given to any student yet.</p>
      <Field id="reject-note" label="Note" optional hint="What to change, for the person who made the list.">
        <Input id="reject-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
