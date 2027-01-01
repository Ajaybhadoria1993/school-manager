import { useState } from "react";
import { Eye, Send, Smartphone, Table2, TriangleAlert, Undo2 } from "lucide-react";
import { useGetClassReportCardsQuery, useSetReportsPublishedMutation } from "../../redux/api/examsApi";
import { useAppSelector } from "../../redux/hooks";
import type { ReportState } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { canOnSchool } from "../../utils/permissions";
import { matchesStudent } from "../../utils/exams";
import { noPaperLine } from "../../utils/release";
import { ConfirmModal } from "../classes/ConfirmModal";
import { DocumentDialog } from "../documents/DocumentDialog";
import { ReportCardView } from "../documents/ReportCardView";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Notice } from "../ui/Notice";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { ClassMarksheetsDialog } from "./ClassMarksheetsDialog";
import { ClassRemarkBox } from "./ClassRemarkBox";
import { SendToParentsDialog } from "./SendToParentsDialog";
import { StudentSearch } from "./StudentSearch";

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
  const [sheets, setSheets] = useState(false);
  const [sending, setSending] = useState(false);
  // Only the school, and whoever it gave the permission (2026-12-31), sends results to the parents' app: a class teacher publishes, the school checks and decides who gets it.
  const maySend = canOnSchool(useAppSelector((state) => state.auth.user), "exams.release");
  const [asking, setAsking] = useState<"publish" | "withdraw" | null>(null);
  // Whoever sends results has one button for it: sending publishes the class too (2027-01-01, the owner), so a Publish beside it only confused.
  const mayPublish = report.canPublish && !maySend && !report.published;
  const mayTakeBack = !!report.published && (report.canTakeBack ?? report.canPublish);
  const place = { examId, classId: unit.classId, sectionId: unit.sectionId };

  // Nothing to publish for a class with no children.
  if (unit.students === 0) return null;

  const change = async (published: boolean) => {
    await set({ ...place, published }).unwrap();
    toast.push("success", published ? `Report cards of ${unit.label} are published. The school will check them and send them to the parent app.` : `Report cards of ${unit.label} are taken back.`);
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
            <p className="mt-1 text-foreground-muted">
              {report.sent
                ? `Sent to the parent app: ${report.sent.count} of ${report.sent.of}`
                : "Every parent of this class sees the report cards."}
              {report.sent && !maySend && (report.canPublish && !mayTakeBack ? " · Only the school can take it back" : " · The school sends each child")}
            </p>
          </>
        ) : report.ready ? (
          <p className="font-semibold text-foreground">All marks are in</p>
        ) : (
          <p className="font-semibold text-foreground-muted">Marks still to come: {waitingLine(report.waiting)}</p>
        )}
      </div>
      {/* The school's own marksheet fills as the marks come in, so it is there before everything is in. */}
      <Button variant="outline" onClick={() => setSheets(true)}>
        <Table2 className="size-4" aria-hidden />
        Marksheets
      </Button>
      {(report.ready || report.published) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setPreviewing(true)}>
            <Eye className="size-4" aria-hidden />
            Preview report cards
          </Button>
          {maySend && (
            <Button onClick={() => setSending(true)}>
              <Smartphone className="size-4" aria-hidden />
              Send to parent app
            </Button>
          )}
          {mayPublish && (
            <Button onClick={() => setAsking("publish")}>
              <Send className="size-4" aria-hidden />
              Publish
            </Button>
          )}
          {mayTakeBack && (
            <Button variant="outline" onClick={() => setAsking("withdraw")}>
              <Undo2 className="size-4" aria-hidden />
              Take back
            </Button>
          )}
        </div>
      )}

      {sheets && <ClassMarksheetsDialog classId={unit.classId} sectionId={unit.sectionId} label={unit.label} onClose={() => setSheets(false)} />}

      {sending && <SendToParentsDialog examId={examId} classId={unit.classId} sectionId={unit.sectionId} label={unit.label} onClose={() => setSending(false)} />}

      {previewing && <Preview place={place} title={`Report cards · ${unit.label}`} canPublish={report.canPublish} sent={!mayTakeBack} onClose={() => setPreviewing(false)} />}

      {asking === "publish" && (
        <ConfirmModal title={`Publish the report cards of ${unit.label}?`} confirmLabel="Publish" icon={Send} tone="primary" onClose={() => setAsking(null)} onConfirm={() => change(true)}>
          {/* A subject whose paper was never made is not waited for: said here, before it is too late. */}
          {report.noPaper && <Notice icon={TriangleAlert}>{noPaperLine(report.noPaper)}</Notice>}
          <p>
            The results go to the school. The school checks them and then sends them to the parent app. Teachers cannot change the marks after this without the school admin&apos;s permission, and the remarks are locked. You can take it back until the school sends it.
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
function Preview({ place, title, canPublish, sent, onClose }: { place: { examId: string; classId: string; sectionId: string | null }; title: string; canPublish: boolean; /** The parents see it, so the class teacher cannot take it back. */ sent: boolean; onClose: () => void }) {
  const res = useGetClassReportCardsQuery(place, { refetchOnMountOrArgChange: true });
  const items = res.currentData?.data.items;
  // The server says who may write the remark now: a published class is shut for its class teacher, never for the school.
  const canRemark = res.currentData?.data.canRemark ?? false;
  const [search, setSearch] = useState("");
  const found = items?.filter((c) => matchesStudent(c.student, search)).length ?? 0;
  return (
    <DocumentDialog
      title={title}
      onClose={onClose}
      ready={found > 0}
      extra={
        items && items.length > 0 ? (
          <div className="mb-4">
            <StudentSearch id="report-card-student" value={search} onChange={setSearch} className="w-full sm:w-72" />
            {canPublish && !canRemark && (
              <p className="mt-2 text-sm font-semibold text-foreground-muted">{sent ? "Sent to the parents, so the remarks are locked. Ask the school admin to change one." : "Published, so the remarks are locked. Take back to change one."}</p>
            )}
            {found === 0 && <p className="mt-4 text-sm text-foreground-muted">No student here.</p>}
          </div>
        ) : undefined
      }
    >
      {items ? (
        items.map((c) => (
          // A card that is not searched for is hidden, not taken away: a remark being written in it stays. Print prints the ones shown.
          <div key={c.student.id} className="print-page" hidden={!matchesStudent(c.student, search)}>
            <ReportCardView card={c} />
            {canRemark && <ClassRemarkBox place={place} studentId={c.student.id} saved={c.remark} />}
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
