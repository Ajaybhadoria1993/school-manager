import { useState } from "react";
import { Rocket } from "lucide-react";
import { Button } from "@heroui/react";
import { useGetPendingResultsQuery, usePromoteClassMutation } from "../../../redux/api/studentsApi";
import type { PendingResult } from "../../../types";
import { plural } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { wholeSchool } from "../../../utils/promotion";
import { namesPreview } from "../../../utils/students";
import { AppModal, CancelButton } from "../../ui/AppModal";
import { useToast } from "../../ui/toast-context";

/**
 * Everyone who waits goes up at once, class after class, the highest first (each makes room for the one below it). Said before it is done:
 * how many students of which class go where, who is held back, and who waits still: a class whose next class has to be chosen, and the
 * last class, which nobody leaves by this button. Each class is a request of its own, so a big school is not one long request; what is done stays done,
 * a class that could not be promoted is named, and pressing again does the rest.
 */
export function PromoteSchoolDialog({ items: waiting, onClose }: { items: PendingResult[]; onClose: () => void }) {
  // As it was when the window was opened: the list on the page gets shorter meanwhile.
  const [{ items, ...plan }] = useState(() => ({ items: waiting, ...wholeSchool(waiting) }));
  const pending = useGetPendingResultsQuery();
  const [promote] = usePromoteClassMutation();
  const { push } = useToast();
  const [at, setAt] = useState<number | null>(null);
  const [failed, setFailed] = useState<{ className: string; message: string }[] | null>(null);
  const busy = at !== null;
  // Read from the lowest class up, as on the page.
  const shown = [...new Set(items.map((x) => x.classId))].flatMap((id) => plan.going.filter((g) => g.classId === id));
  const total = plan.going.reduce((sum, g) => sum + g.count, 0);
  const full = plan.waiting.filter((w) => plan.going.some((g) => g.toId === w.classId));

  async function send() {
    const problems: { className: string; message: string }[] = [];
    for (const [i, g] of plan.going.entries()) {
      setAt(i);
      try {
        await promote({ classId: g.classId, ...(g.choice ? { toClassId: g.toId } : {}) }).unwrap();
      } catch (err) {
        const said = getApiError(err);
        // Somebody else has promoted them meanwhile.
        if (said?.code !== "STUDENT_NOT_IN_PROMOTION") problems.push({ className: g.className, message: said?.message ?? "Could not save. Please try again." });
      }
    }
    const left = (await pending.refetch()).data?.data.items ?? [];
    const sent = new Set(plan.going.flatMap((g) => g.ids));
    const moved = total - left.filter((x) => sent.has(x.studentId)).length;
    if (moved > 0) push("success", `${plural(moved, "student")} promoted`);
    setAt(null);
    if (problems.length > 0) setFailed(problems);
    else onClose();
  }

  if (failed) {
    return (
      <AppModal title="Some classes weren't promoted" icon={Rocket} tone="danger" asks={false} onClose={onClose} footer={<CancelButton look="secondary" onClose={onClose}>Close</CancelButton>}>
        <ul role="alert" className="space-y-2 text-sm text-danger">
          {failed.map((f) => (
            <li key={f.className}>
              <strong>{f.className}</strong>: {f.message}
            </li>
          ))}
        </ul>
        <p className="text-sm text-foreground-muted">These students are still on the list. The other classes are done.</p>
      </AppModal>
    );
  }

  return (
    <AppModal
      title="Promote the whole school?"
      icon={Rocket}
      tone="primary"
      busy={busy}
      asks={false}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" isPending={busy} onPress={() => void send()}>
            Promote {plural(total, "student")}
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        <strong className="text-foreground">{plural(total, "student")}</strong> will move to the next class now. Seats are added where they're needed.
      </p>
      <ul aria-label="Who goes up" className="max-h-56 divide-y divide-surface-muted overflow-y-auto text-sm">
        {shown.map((g) => (
          <li key={g.classId} className="flex items-center justify-between gap-3 py-2">
            <span className="font-semibold text-foreground">
              {g.className} to {g.toName}
            </span>
            <span className="tabular-nums text-foreground-muted">{plural(g.count, "student")}</span>
          </li>
        ))}
      </ul>
      {plan.held.length > 0 && (
        <p className="rounded-xl bg-warning-soft/60 px-4 py-3 text-sm text-foreground">
          <strong>{plural(plan.held.length, "student")} held back</strong> (failed, or marked Stay or Leave): {namesPreview(plan.held.map((x) => x.name))}. You can decide about them one by one afterwards.
        </p>
      )}
      {plan.waiting.length > 0 && (
        <div className="space-y-1 rounded-xl bg-warning-soft/60 px-4 py-3 text-sm text-foreground">
          <p className="font-semibold">These students will keep waiting:</p>
          <ul aria-label="Who waits" className="space-y-1">
            {plan.waiting.map((w) => (
              <li key={w.classId}>
                {w.className}, {plural(w.count, "student")}: {w.why}
              </li>
            ))}
          </ul>
          {full.length > 0 && (
            <p>
              {full.map((w) => w.className).join(" and ")} may need extra seats, because last year's students are still there. To avoid that, finish {full.length === 1 ? "that class" : "those classes"} first.
            </p>
          )}
        </div>
      )}
      <p aria-live="polite" className="text-sm font-semibold text-foreground">
        {at !== null && `Promoting ${plan.going[at].className} (${at + 1} of ${plan.going.length}). Please keep this page open.`}
      </p>
    </AppModal>
  );
}
