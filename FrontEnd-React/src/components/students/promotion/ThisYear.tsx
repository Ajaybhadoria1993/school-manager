import { useState } from "react";
import { ChevronDown, Hash, Repeat2, TrendingUp, type LucideIcon } from "lucide-react";
import { useCan } from "../../../hooks/useCan";
import { useGetPendingResultsQuery, useUndoStayMutation } from "../../../redux/api/studentsApi";
import type { StayedStudent } from "../../../types";
import { plural } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { cn } from "../../../utils/helpers";
import { Button } from "../../ui/Button";
import { useToast } from "../../ui/toast-context";
import { useAsk } from "../../ui/useAsk";
import { BringBackDialog } from "./BringBackDialog";
import { RollNumbersDialog } from "./RollNumbersDialog";
import { StudentTags } from "../StudentTags";

/**
 * The promotion the running year began with, once it is done: how many went up (one promoted by mistake is brought back), who stays (Undo
 * puts them back among those who wait), and the roll numbers, which a new year starts without. Nothing to show draws nothing.
 */
export function ThisYear({ mayEnter }: { mayEnter: boolean }) {
  const can = useCan();
  const [dialog, setDialog] = useState<"back" | "rolls" | null>(null);
  const [open, setOpen] = useState(false);
  const data = useGetPendingResultsQuery().data?.data;
  const { year, promoted = 0, stayed = [], withoutRoll = 0 } = data ?? {};
  const rolls = withoutRoll > 0 && can("students.edit");
  if (!year || (promoted === 0 && stayed.length === 0 && !rolls)) return null;

  return (
    <section aria-label={`Promotion into ${year.name}`} className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <h2 className="text-section-heading border-b border-border bg-background px-4 py-3">Promotion into {year.name}</h2>
      <ul className="divide-y divide-surface-muted">
        {promoted > 0 && (
          <Fact
            icon={TrendingUp}
            text={`${plural(promoted, "student")} moved up to the next class`}
            action={
              mayEnter && (
                <Button size="sm" variant="outline" onClick={() => setDialog("back")}>
                  Promoted by mistake?
                </Button>
              )
            }
          />
        )}
        {stayed.length > 0 && (
          <Fact
            icon={Repeat2}
            text={`${plural(stayed.length, "student")} ${stayed.length === 1 ? "is" : "are"} staying in the same class`}
            action={
              <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? "Hide" : "See them"}
                <ChevronDown className={cn("size-4 transition-transform", !open && "-rotate-90")} aria-hidden />
              </Button>
            }
          >
            {open && <Stayed items={stayed} mayEnter={mayEnter} />}
          </Fact>
        )}
        {rolls && (
          <Fact
            icon={Hash}
            text={`${plural(withoutRoll, "student")} ${withoutRoll === 1 ? "doesn't" : "don't"} have a roll number yet`}
            action={
              <Button size="sm" variant="outline" onClick={() => setDialog("rolls")}>
                Give roll numbers
              </Button>
            }
          />
        )}
      </ul>
      {dialog === "back" && <BringBackDialog year={year.name} onClose={() => setDialog(null)} />}
      {dialog === "rolls" && <RollNumbersDialog year={year.name} missing={withoutRoll} onClose={() => setDialog(null)} />}
    </section>
  );
}

function Fact({ icon: Icon, text, action, children }: { icon: LucideIcon; text: string; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-sm">
        <Icon className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="flex-1 basis-52 font-semibold text-foreground">{text}</span>
        {action}
      </div>
      {children}
    </li>
  );
}

/** Who stays this year, by the list or by a press since: Undo (a mistake, or a second exam that was passed) lets them wait again. */
function Stayed({ items, mayEnter }: { items: StayedStudent[]; mayEnter: boolean }) {
  const { push } = useToast();
  const sure = useAsk();
  const [undo, { isLoading }] = useUndoStayMutation();
  const [problem, setProblem] = useState<string | null>(null);

  async function wait({ batchId, studentId }: StayedStudent) {
    setProblem(null);
    try {
      const res = await undo({ batchId, studentId }).unwrap();
      push("success", res.message ?? "Undone");
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <div className="border-t border-surface-muted bg-background/60">
      {mayEnter && <p className="px-4 pt-2.5 text-xs text-foreground-muted">Marked by mistake, or passed a second exam since? Press Undo and they go back to Not promoted yet, where you can promote them.</p>}
      {problem && (
        <p role="alert" className="px-4 pt-2 text-sm text-danger">
          {problem}
        </p>
      )}
      <ul aria-label="Students who stay" className="max-h-80 divide-y divide-surface-muted overflow-y-auto">
        {items.map((item) => (
          <li key={`${item.batchId}:${item.studentId}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
            <span className="min-w-40 flex-1">
              <span className="block font-semibold text-foreground">{item.name}<StudentTags id={item.studentId} /></span>
              <span className="block font-mono text-xs text-foreground-muted">{item.admissionNumber}</span>
            </span>
            <span className="text-foreground-muted">
              Stays in {item.className}
              {(item.failed ?? []).length > 0 ? ` · failed in ${item.failed!.join(", ")}` : item.percent != null ? ` · ${item.percent}%` : ""}
            </span>
            {mayEnter && (
              <Button size="sm" variant="outline" aria-label={`${item.name}: Undo Stay`} disabled={isLoading} onClick={() => sure.ask({ say: `${item.name} will go back to Not promoted yet.`, yes: "Yes, undo" }, () => wait(item))}>
                Undo
              </Button>
            )}
          </li>
        ))}
      </ul>
      {sure.dialog}
    </div>
  );
}
