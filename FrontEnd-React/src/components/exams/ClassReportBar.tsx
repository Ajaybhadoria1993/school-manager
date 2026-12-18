import { useState } from "react";
import { Eye, Send, Undo2 } from "lucide-react";
import { useGetClassReportCardsQuery, useSetReportsPublishedMutation } from "../../redux/api/examsApi";
import type { ReportState } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { ConfirmModal } from "../classes/ConfirmModal";
import { DocumentDialog } from "../documents/DocumentDialog";
import { ReportCardView } from "../documents/ReportCardView";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { ClassRemarkBox } from "./ClassRemarkBox";

/** "17 Dec" from the server's timestamp. */
const dayOf = (at: string) => new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** "Mathematics (2 left), English (1 left)". */
const waitingLine = (waiting: ReportState["waiting"]) => waiting.map((w) => `${w.subject} (${w.left} left)`).join(", ");

/**
 * The report cards of one class on the class teacher's My class marksheet (2026-12-17, the owner: "saare teachers ke marks aa jaye to mere paas Preview ka
 * button aaye, school ke format mein; main publish karun tabhi parent ko apne bache ke marks dikhe"). Until every child has a result in every paper it says
 * which subjects are still to come; then **Preview** opens every child's card as the school prints it, and **Publish** lets the parents see it. A published
 * class can be **taken back**: the parents' marks and report card are hidden again and nothing is deleted. A helper teacher only reads. The school's Result page has the
 * same bar for a class that is opened (the school publishes any class).
 */
export function ClassReportBar({ examId, unit }: { examId: string; unit: { classId: string; sectionId: string | null; label: string; students: number; report: ReportState } }) {
  const { report } = unit;
  const toast = useToast();
  const [set] = useSetReportsPublishedMutation();
  const [previewing, setPreviewing] = useState(false);
  const [asking, setAsking] = useState<"publish" | "withdraw" | null>(null);
  const place = { examId, classId: unit.classId, sectionId: unit.sectionId };

  // Nothing to publish for a class with no children.
  if (unit.students === 0) return null;

  const change = async (published: boolean) => {
    await set({ ...place, published }).unwrap();
    toast.push("success", published ? `Report cards of ${unit.label} are published. The parents can see them now.` : `Report cards of ${unit.label} are taken back.`);
  };

  return (
    <div aria-label={`Report cards of ${unit.label}`} role="group" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-surface px-4 py-3 shadow-sm">
      <div className="min-w-0 flex-1 text-sm">
        {report.published ? (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <Badge tone="success">Published</Badge>
              <span className="font-semibold text-foreground">
                {dayOf(report.published.at)} by {report.published.by}
              </span>
            </p>
            {/* Published and then not complete again (a child joined, a paper was added): the parents still see the class, so the teacher is told what is missing. */}
            {!report.ready && <p className="mt-1 font-semibold text-foreground-muted">Marks still to come: {waitingLine(report.waiting)}</p>}
          </>
        ) : report.ready ? (
          <p className="font-semibold text-foreground">All marks are in</p>
        ) : (
          <p className="font-semibold text-foreground-muted">Marks still to come: {waitingLine(report.waiting)}</p>
        )}
      </div>
      {(report.ready || report.published) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setPreviewing(true)}>
            <Eye className="size-4" aria-hidden />
            Preview report cards
          </Button>
          {report.canPublish && !report.published && (
            <Button onClick={() => setAsking("publish")}>
              <Send className="size-4" aria-hidden />
              Publish
            </Button>
          )}
          {report.canPublish && report.published && (
            <Button variant="outline" onClick={() => setAsking("withdraw")}>
              <Undo2 className="size-4" aria-hidden />
              Take back
            </Button>
          )}
        </div>
      )}

      {previewing && <Preview place={place} title={`Report cards · ${unit.label}`} canWrite={report.canPublish} onClose={() => setPreviewing(false)} />}

      {asking === "publish" && (
        <ConfirmModal title={`Publish the report cards of ${unit.label}?`} confirmLabel="Publish" icon={Send} tone="primary" onClose={() => setAsking(null)} onConfirm={() => change(true)}>
          <p>
            Each parent will see their child&apos;s marks and report card, and will be told. You can take it back later.
          </p>
        </ConfirmModal>
      )}
      {asking === "withdraw" && (
        <ConfirmModal title={`Take back the report cards of ${unit.label}?`} confirmLabel="Take back" icon={Undo2} tone="primary" onClose={() => setAsking(null)} onConfirm={() => change(false)}>
          <p>The parents will not see their child&apos;s marks or report card until you publish again. Nothing is deleted.</p>
        </ConfirmModal>
      )}
    </div>
  );
}

/** Every child's report card, read only when the window is opened. */
function Preview({ place, title, canWrite, onClose }: { place: { examId: string; classId: string; sectionId: string | null }; title: string; canWrite: boolean; onClose: () => void }) {
  const res = useGetClassReportCardsQuery(place, { refetchOnMountOrArgChange: true });
  const items = res.currentData?.data.items;
  return (
    <DocumentDialog title={title} onClose={onClose} ready={!!items && items.length > 0}>
      {items ? (
        items.map((c) => (
          <div key={c.student.id} className="print-page">
            <ReportCardView card={c} />
            {canWrite && <ClassRemarkBox place={place} studentId={c.student.id} saved={c.remark} />}
          </div>
        ))
      ) : res.error && !res.isFetching ? (
        <p className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the report cards."}</p>
      ) : (
        <Skeleton className="h-64 rounded-2xl" />
      )}
    </DocumentDialog>
  );
}
