import { useState } from "react";
import { BookOpenText, CalendarDays, Clock, DoorOpen, Eye, NotebookPen } from "lucide-react";
import { useChangeLock } from "../../hooks/useChangeLock";
import type { ChangeTarget, MyExamPaper } from "../../types";
import { isFresh, mayChangeNow } from "../../utils/changeRequests";
import { CHAPTERS_STATUS_LABEL, CHAPTERS_STATUS_TONE, chaptersStatus, filterPapers, PAPERS_FILTER_OPTIONS, type PapersFilter } from "../../utils/examChapters";
import { diaryStamp } from "../../utils/diaryEdits";
import { clock12, comeBy, sheetDate, sheetDay } from "../../utils/exams";
import { todayInIndia } from "../../utils/students";
import { ChangeTill } from "../requests/ChangeTill";
import { LockedActions } from "../requests/LockedActions";
import { AppModal } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Select } from "../ui/Select";
import { SyllabusPart } from "./Syllabus";
import { SyllabusDialog } from "./SyllabusDialog";

/**
 * My papers (2026-12-09, the owner: "ek aur tab do jis m sirf uss teacher ka rhe ... english ka exm h ess class ka, etni date, etne bje tk, room
 * number bhi ... apne chapters likh pau"): one card for each class where the teacher teaches the paper's subject, like CW & Homework's (2026-12-10,
 * the owner): who wrote the syllabus and when, **Preview** to read it, **Change** (or **Write syllabus**) for the chapters and their photos
 * (SyllabusDialog), saved at once and shown in the time tables. Who wrote it changes it for 15 minutes (2026-12-29, the owner), then **Request**:
 * once the school admin accepts, one change.
 */
export function MyPapers({ papers }: { papers: MyExamPaper[] }) {
  const [filter, setFilter] = useState<PapersFilter>("all");
  const lock = useChangeLock(papers.some((p) => p.canWriteChapters !== false && isShut(p)));
  if (papers.length === 0) {
    return <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">You have no paper in this exam</Card>;
  }
  const shown = filterPapers(papers, filter);
  return (
    <div className="space-y-4">
      <div className="max-w-xs">
        <Select aria-label="Syllabus status" value={filter} onChange={(v) => setFilter(v as PapersFilter)} options={PAPERS_FILTER_OPTIONS} />
      </div>
      {shown.length === 0 ? (
        <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">No paper here</Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {shown.map((p) => (
            <PaperCard key={`${p.paperId}:${p.classId}`} paper={p} lock={lock} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Written, and not the reader's to change on their own any more. */
const isShut = ({ chapters: c }: MyExamPaper) => c.approved !== null && !isFresh(c);

/** When the syllabus was written and last changed, by whom, and until when it may be changed (the server keeps the rule). */
function SyllabusStamp({ chapters, writer }: { chapters: MyExamPaper["chapters"]; writer: boolean }) {
  const { writtenAt, changedAt, writtenBy } = chapters;
  const by = writtenBy ? ` by ${writtenBy}` : "";
  return (
    <p className="space-y-0.5 text-xs text-foreground-muted">
      {writtenAt && <span className="block">{`Written ${diaryStamp(writtenAt)}${changedAt ? "" : by}`}</span>}
      {changedAt && <span className="block">{`Last changed ${diaryStamp(changedAt)}${by}`}</span>}
      {writer && <ChangeTill of={[chapters]} />}
    </p>
  );
}

function PaperCard({ paper, lock }: { paper: MyExamPaper; lock: ReturnType<typeof useChangeLock> }) {
  const [open, setOpen] = useState<"preview" | "write" | null>(null);
  const c = paper.chapters;
  const written = c.approved !== null;
  const writer = paper.canWriteChapters !== false;
  const target: ChangeTarget = { kind: "exam_chapters", targetId: c.id ?? "", part: "chapters" };
  const state = lock.stateOf(target, isShut(paper));
  const canWrite = writer && mayChangeNow(state);
  const status = chaptersStatus(paper.chapters);
  const name = `${paper.subject.name} · ${paper.className}`;
  const today = todayInIndia();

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

      {written && <SyllabusStamp chapters={c} writer={writer} />}

      {(written || canWrite) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {written && (
            <Button size="sm" variant="outline" aria-label={`Preview ${name}`} onClick={() => setOpen("preview")}>
              <Eye className="size-4" aria-hidden />
              Preview
            </Button>
          )}
          {canWrite && (
            <Button size="sm" variant={written ? "outline" : "primary"} aria-label={written ? `Change ${name}` : `Write syllabus of ${name}`} onClick={() => setOpen("write")}>
              <NotebookPen className="size-4" aria-hidden />
              {written ? "Change" : "Write syllabus"}
            </Button>
          )}
          {writer && !canWrite && <LockedActions state={state} target={target} label={`Exam syllabus of ${name}`} />}
        </div>
      )}
      {open === "preview" && (
        <AppModal title={`Syllabus: ${name}`} icon={BookOpenText} onClose={() => setOpen(null)}>
          <SyllabusPart text={c.approved ?? ""} files={c.approvedFiles} />
        </AppModal>
      )}
      {open === "write" && <SyllabusDialog paper={paper} onSaved={lock.refresh} onClose={() => setOpen(null)} />}
    </Card>
  );
}
