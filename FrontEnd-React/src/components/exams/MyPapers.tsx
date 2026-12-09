import { useState } from "react";
import { CalendarDays, Clock, DoorOpen, Lock } from "lucide-react";
import { useWriteExamChaptersMutation } from "../../redux/api/examsApi";
import { useAppSelector } from "../../redux/hooks";
import type { MyExamPaper } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { decidesRequests } from "../../utils/changeRequests";
import { CHAPTERS_STATUS_LABEL, CHAPTERS_STATUS_TONE, chaptersStatus, filterPapers, PAPERS_FILTER_OPTIONS, type PapersFilter } from "../../utils/examChapters";
import { clock12, comeBy, sheetDate, sheetDay } from "../../utils/exams";
import { todayInIndia } from "../../utils/students";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Select } from "../ui/Select";

const areaClass =
  "w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-[#94a3b8] focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15";

/**
 * My papers (2026-12-09, the owner: "ek aur tab do jis m sirf uss teacher ka rhe ... english ka exm h ess class ka, etni date, etne bje tk, room
 * number bhi ... apne chapters likh pau ... Request jayegi, admin accept kega"): one card for each class where the teacher teaches the paper's
 * subject. The chapters a teacher writes go to the school admin (Requests); the time tables show them once accepted. They are never deleted:
 * a change is a new request, and a declined change leaves the old chapters. The admin's own are saved at once.
 */
export function MyPapers({ papers }: { papers: MyExamPaper[] }) {
  const [filter, setFilter] = useState<PapersFilter>("all");
  if (papers.length === 0) {
    return <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">You have no paper in this exam</Card>;
  }
  const shown = filterPapers(papers, filter);
  return (
    <div className="space-y-4">
      <div className="max-w-xs">
        <Select aria-label="Chapters status" value={filter} onChange={(v) => setFilter(v as PapersFilter)} options={PAPERS_FILTER_OPTIONS} />
      </div>
      {shown.length === 0 ? (
        <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">No paper here</Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {shown.map((p) => (
            <PaperCard key={`${p.paperId}:${p.classId}`} paper={p} />
          ))}
        </div>
      )}
    </div>
  );
}

function PaperCard({ paper }: { paper: MyExamPaper }) {
  const decides = decidesRequests(useAppSelector((state) => state.auth.user));
  const [write, { isLoading }] = useWriteExamChaptersMutation();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const c = paper.chapters;
  const status = chaptersStatus(c);
  const name = `${paper.subject.name} · ${paper.className}`;
  const today = todayInIndia();
  const id = `chapters-${paper.paperId}-${paper.classId}`;

  const send = async () => {
    if (draft === null || draft.trim() === "") return setError("Write the chapters");
    setError(null);
    try {
      await write({ paperId: paper.paperId, classId: paper.classId, text: draft.trim() }).unwrap();
      setDraft(null);
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not send the chapters.");
    }
  };

  return (
    <Card role="region" aria-label={name} className="space-y-3 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-base font-bold text-foreground">{name}</h3>
        <Badge tone={CHAPTERS_STATUS_TONE[status]}>{CHAPTERS_STATUS_LABEL[status]}</Badge>
      </div>

      <ul className="space-y-1.5 text-sm text-foreground">
        <li className="flex items-center gap-2">
          <CalendarDays className="size-4 shrink-0 text-foreground-muted" aria-hidden />
          <span className="font-semibold">{`${sheetDay(paper.date)}, ${sheetDate(paper.date)}`}</span>
          {paper.date === today && <Badge tone="primary">Today</Badge>}
          {paper.holiday && <Badge tone="warning">Holiday: {paper.holiday}</Badge>}
        </li>
        <li className="flex items-center gap-2">
          <Clock className="size-4 shrink-0 text-foreground-muted" aria-hidden />
          <span>{`${clock12(paper.startTime)} to ${clock12(paper.endTime)}`}</span>
          {paper.reportTime && <span className="text-xs font-semibold text-primary-deep">{comeBy(paper.reportTime)}</span>}
        </li>
        {paper.rooms.length > 0 && (
          <li className="flex items-center gap-2">
            <DoorOpen className="size-4 shrink-0 text-foreground-muted" aria-hidden />
            <span>{paper.rooms.join(", ")}</span>
          </li>
        )}
      </ul>

      <div className="space-y-2 border-t border-border pt-3 text-sm">
        <p className="text-xs font-bold uppercase tracking-wide text-foreground-muted">Chapters</p>
        {c.approved !== null && <p className="whitespace-pre-line text-foreground">{c.approved}</p>}
        {c.waiting !== null && (
          <p className="whitespace-pre-line rounded-lg bg-warning-soft px-3 py-2 text-foreground">
            <span className="block text-xs font-bold text-foreground-muted">Sent to admin</span>
            {c.waiting}
          </p>
        )}
        {c.waiting === null && c.declined && (
          <p className="rounded-lg bg-danger-soft px-3 py-2 text-foreground">
            <span className="block text-xs font-bold text-danger">{c.approved !== null ? "Change declined" : "Declined"}</span>
            <span className="whitespace-pre-line">{c.declined.text}</span>
            {c.declined.note && <span className="mt-1 block text-xs text-foreground-muted">Admin: {c.declined.note}</span>}
          </p>
        )}
        {status === "none" && draft === null && <p className="text-foreground-muted">Not written yet</p>}

        {draft !== null ? (
          <div className="space-y-2">
            <label htmlFor={id} className="sr-only">{`Chapters of ${name}`}</label>
            <textarea id={id} className={areaClass} rows={4} maxLength={500} placeholder="Ch 1 to Ch 4, Poem: The Brook" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex gap-2">
              <Button size="sm" loading={isLoading} onClick={send}>
                {decides ? "Save" : "Send to admin"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => (setDraft(null), setError(null))}>
                Cancel
              </Button>
            </div>
          </div>
        ) : c.waiting !== null ? (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground-muted">
            <Lock className="size-3.5" aria-hidden />
            You can change it after the admin answers
          </p>
        ) : (
          <Button size="sm" variant={c.approved === null ? "primary" : "outline"} onClick={() => setDraft(c.approved ?? c.declined?.text ?? "")}>
            {c.approved === null ? "Write chapters" : "Change chapters"}
          </Button>
        )}
      </div>
    </Card>
  );
}
