import { useState } from "react";
import { BookOpenText, CalendarDays, Clock, DoorOpen } from "lucide-react";
import type { MyExamPaper } from "../../types";
import { CHAPTERS_STATUS_LABEL, CHAPTERS_STATUS_TONE, chaptersStatus, filterPapers, PAPERS_FILTER_OPTIONS, type PapersFilter } from "../../utils/examChapters";
import { clock12, comeBy, sheetDate, sheetDay } from "../../utils/exams";
import { todayInIndia } from "../../utils/students";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Select } from "../ui/Select";
import { SyllabusDialog } from "./SyllabusDialog";

/**
 * My papers (2026-12-09, the owner: "ek aur tab do jis m sirf uss teacher ka rhe ... english ka exm h ess class ka, etni date, etne bje tk, room
 * number bhi ... apne chapters likh pau"): one card for each class where the teacher teaches the paper's subject. The chapters (and photos of
 * the syllabus) are behind the card's **Syllabus** button (SyllabusDialog): saved at once and shown in the time tables (2026-12-10, "koe cheez
 * send to admin nhi"); a teacher may change them twice.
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
  const [open, setOpen] = useState(false);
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

      <div className="border-t border-border pt-3">
        <Button size="sm" variant={status === "none" && paper.canWriteChapters !== false ? "primary" : "outline"} onClick={() => setOpen(true)}>
          <BookOpenText className="size-4" aria-hidden />
          Syllabus
        </Button>
      </div>
      {open && <SyllabusDialog paper={paper} onClose={() => setOpen(false)} />}
    </Card>
  );
}
