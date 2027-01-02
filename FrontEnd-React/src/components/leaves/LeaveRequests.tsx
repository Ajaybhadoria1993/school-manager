import { useState, type ReactNode } from "react";
import { Check, MailCheck, X } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { dayRange } from "../../utils/calendar";
import { answerLine, leaveDays } from "../../utils/leaves";
import { todayInIndia } from "../../utils/students";
import type { Leave, LeaveCounts, LeaveList, OtherLeave } from "../../types";
import { useSave } from "../classes/useSave";
import { useTrailTab } from "../layout/trailContext";
import { StudentAvatar } from "../students/StudentAvatar";
import { StudentsNotice } from "../students/StudentsNotice";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { useResultModal, type ResultNext } from "../ui/ResultModal";
import { Skeleton } from "../ui/Skeleton";
import { LeavePeriods } from "./LeavePeriods";
import { LeaveStatusBadge, RequestBadge } from "./LeaveBits";
import { StudentTags } from "../students/StudentTags";

/** One leave as the list draws it, whether a child's, a teacher's or a staff member's. */
export interface LeaveRow extends Pick<Leave, "id" | "fromDate" | "toDate" | "days" | "reason" | "status" | "note" | "decidedBy" | "cancelledBy" | "cancelledAt"> {
  name: string;
  /** What the colour of the round picture follows. */
  seed: string;
  /** The child whose leave it is (their RTE / BPL tag); none for a teacher or the staff. */
  studentId?: string;
  /** Under the name: the class and who asked, or the person's role. */
  line: string;
  /** This person may answer it. */
  canDecide: boolean;
  /** A teacher's leave whose days are not over: their periods on them are shown while answering. */
  hasPeriods?: boolean;
  /** Who else is away, or asks to be, on these days (a teacher's or a staff member's leave): shown while answering. */
  others?: OtherLeave[];
  /** A button of its own under an answered one (Arrange periods). */
  extra?: ReactNode;
}

type Answer = "approved" | "declined";
type Decide = (answer: { id: string; status: Answer; note: string | null }) => Promise<unknown>;

/** The lists of one kind of leave. A request stays New until its last day has passed; one nobody answered by then is under Pending. */
const LISTS: { value: LeaveList; label: string; empty: string }[] = [
  { value: "new", label: "New", empty: "No new request" },
  { value: "late", label: "Pending", empty: "No pending leave" },
  { value: "all", label: "All", empty: "No leave yet" },
];

/** Who else is away on the days being answered, or has asked to be. */
function OthersOnLeave({ others }: { others: OtherLeave[] }) {
  if (others.length === 0) return <p className="text-sm font-semibold text-foreground-muted">Nobody else is on leave</p>;
  return (
    <section aria-label="Also on leave" className="space-y-1.5">
      <h3 className="text-sm font-bold text-foreground">Also on leave ({others.length})</h3>
      <ul className="max-h-44 divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {others.map((o) => (
          <li key={o.id} className="flex items-center gap-3 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">{o.name}</p>
              <p className="text-xs text-foreground-muted">{dayRange(o.fromDate, o.toDate)}</p>
            </div>
            <LeaveStatusBadge status={o.status} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Approve or Decline: the days and why they asked, and the school's own reason, which may stay empty and which they are shown. */
function AnswerDialog({ row, status, decide, onClose, onDone }: { row: LeaveRow; status: Answer; decide: Decide; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const { busy, error, run } = useSave(onDone);
  const approve = status === "approved";
  const word = approve ? "Approve" : "Decline";
  return (
    <AppModal
      title={`${word} the leave of ${row.name}?`}
      icon={approve ? Check : X}
      tone={approve ? "primary" : "danger"}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <HeroButton variant={approve ? "primary" : "danger"} isPending={busy} onPress={() => void run(() => decide({ id: row.id, status, note: note.trim() || null }))}>
            {word}
          </HeroButton>
        </>
      }
    >
      <div className="space-y-1 rounded-lg bg-background px-3 py-2 text-sm text-foreground">
        <p className="font-semibold">{leaveDays(row)}</p>
        <p className="break-words">{row.reason}</p>
      </div>
      {row.hasPeriods && <LeavePeriods leaveId={row.id} />}
      {row.others && <OthersOnLeave others={row.others} />}
      <Field id="leave-answer-reason" label="Your reason" optional>
        <Input id="leave-answer-reason" value={note} maxLength={300} placeholder={approve ? "Get well soon..." : "Exams that day..."} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}

/**
 * The leave requests of one kind of person (2026-12-30, the owner: one Leave page with the students', the teachers' and the staff's): **New** (the
 * nearest day first), **Pending** (nobody answered and the days are over; they can still be answered) and **All**. Approve and Decline each open a
 * window with a reason that may stay empty, and a window says how it ended.
 */
export function LeaveRequests({
  rows,
  error,
  retry,
  list,
  onList,
  counts,
  decide,
  told,
  next,
}: {
  /** Undefined while they are being read. */
  rows: LeaveRow[] | undefined;
  error: unknown;
  retry: () => void;
  list: LeaveList;
  onList: (list: LeaveList) => void;
  counts: LeaveCounts | null | undefined;
  decide: Decide;
  /** What the window after an answer says. */
  told: (row: LeaveRow, status: Answer) => string;
  /** What there is to do after an answer (Arrange periods), a button in that window. */
  next?: (row: LeaveRow, status: Answer) => ResultNext | undefined;
}) {
  const [answering, setAnswering] = useState<{ row: LeaveRow; status: Answer } | null>(null);
  const result = useResultModal();
  const today = todayInIndia();
  useTrailTab(LISTS.find((l) => l.value === list)?.label);

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Which leaves" className="inline-flex max-w-full gap-1 rounded-xl bg-surface-muted p-1">
        {LISTS.map((l) => {
          const open = list === l.value;
          const count = l.value === "new" ? counts?.new : l.value === "late" ? counts?.late : undefined;
          return (
            <button
              key={l.value}
              type="button"
              role="tab"
              aria-selected={open}
              onClick={() => onList(l.value)}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-bold transition-all duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 sm:px-5",
                open ? "bg-primary text-primary-foreground shadow-[0_4px_10px_-2px_rgb(37_99_235/0.45)]" : "text-foreground-muted hover:bg-surface hover:text-foreground"
              )}
            >
              {l.label}
              {!!count && <span className={cn("rounded-full px-1.5 py-0.5 text-xs leading-none", open ? "bg-white/25" : "bg-border")}>{count}</span>}
            </button>
          );
        })}
      </div>

      {error && !rows ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-danger">{getApiError(error)?.message ?? "Could not load the leaves."}</p>
          <Button variant="outline" onClick={retry}>
            Try again
          </Button>
        </Card>
      ) : !rows ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : rows.length === 0 ? (
        <StudentsNotice icon={MailCheck} tone="success" title={LISTS.find((l) => l.value === list)!.empty} />
      ) : (
        <ul aria-label="Leave requests" className="grid gap-4 lg:grid-cols-2">
          {rows.map((row) => (
            <li key={row.id}>
              <article aria-label={row.name} className="h-full space-y-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-card">
                <div className="flex items-start gap-3">
                  <StudentAvatar name={row.name} seed={row.seed} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-center font-bold text-foreground">
<span className="truncate">{row.name}</span>
{row.studentId && <StudentTags id={row.studentId} />}
</p>
                    <p className="text-xs text-foreground-muted">{row.line}</p>
                  </div>
                  <RequestBadge leave={row} today={today} />
                </div>
                <p className="text-sm font-semibold text-foreground">{leaveDays(row)}</p>
                <p className="break-words rounded-lg bg-background px-3 py-2 text-sm text-foreground">{row.reason}</p>
                {answerLine(row) && <p className="break-words text-xs font-semibold text-foreground-muted">{answerLine(row)}</p>}
                {row.status === "pending" && row.canDecide && (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => setAnswering({ row, status: "approved" })}>
                      <Check className="size-4" aria-hidden />
                      Approve
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setAnswering({ row, status: "declined" })}>
                      <X className="size-4" aria-hidden />
                      Decline
                    </Button>
                  </div>
                )}
                {row.extra}
              </article>
            </li>
          ))}
        </ul>
      )}

      {answering && (
        <AnswerDialog
          {...answering}
          decide={decide}
          onClose={() => setAnswering(null)}
          onDone={() => {
            setAnswering(null);
            result.done(answering.status === "approved" ? "Leave approved" : "Leave declined", told(answering.row, answering.status), next?.(answering.row, answering.status));
          }}
        />
      )}
      {result.modal}
    </div>
  );
}
