import { clock12 } from "../../utils/clock";
import { useId, useState, type ReactNode } from "react";
import { BookOpenText, ChevronDown, NotebookPen } from "lucide-react";
import type { DayDiaryItem } from "../../types";
import { diaryTime } from "../../utils/diaryEdits";
import { joinedTimes, subjectKey } from "../../utils/teachingProgress";
import { Badge } from "../ui/Badge";
import { DiaryText } from "../classwork/DiaryText";

/** The same columns for the heading and every row, so the words stand in a line. */
const columns = "grid grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,1fr)_6.5rem_1.5rem] items-center gap-x-3 px-4";

/** The period's time; a subject written outside the timetable has none, so the time it was written stands there. */
function TimeCell({ item }: { item: DayDiaryItem }) {
  if (item.times.length > 0) {
    return (
      <span className="text-xs text-foreground-muted">
        {joinedTimes(item.times).map((t) => (
          <span key={t.start} className="block whitespace-nowrap">{`${clock12(t.start)} – ${clock12(t.end)}`}</span>
        ))}
      </span>
    );
  }
  if (!item.entry) return <span className="text-xs text-foreground-muted">–</span>;
  return (
    <span className="text-xs text-foreground-muted">
      <span className="block whitespace-nowrap">{diaryTime(item.entry.writtenAt)}</span>
      <span className="block text-[0.6875rem]">written</span>
    </span>
  );
}

function Part({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface-muted/60 p-3.5">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground-muted">
        {icon}
        {title}
      </p>
      <div className="text-sm leading-relaxed text-foreground">{children}</div>
    </div>
  );
}

/** One subject of the day. Written: closed to one line, it opens (a press) to the class work and the homework side by side. Not written: one line, nothing to open. */
function Row({ item }: { item: DayDiaryItem }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const summary = (
    <>
      <TimeCell item={item} />
      <span className="truncate font-semibold text-foreground">{item.classLabel}</span>
      <span className="truncate text-foreground">{item.subjectName}</span>
      <span className="justify-self-start">
        <Badge tone={item.entry ? "success" : item.teacherAway ? "neutral" : item.over ? "warning" : "neutral"}>{item.entry ? "Written" : item.teacherAway ? "Away" : item.over ? "Not written" : "Not yet"}</Badge>
      </span>
    </>
  );
  if (!item.entry) {
    return (
      <li className={`${columns} py-3 text-sm`}>
        {summary}
        <span aria-hidden />
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        aria-label={`${item.classLabel} ${item.subjectName}`}
        onClick={() => setOpen((v) => !v)}
        className={`${columns} w-full cursor-pointer py-3 text-left text-sm hover:bg-surface-muted/50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-primary/20`}
      >
        {summary}
        <ChevronDown aria-hidden className={`size-4 text-foreground-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div id={panel} className="grid gap-3 px-4 pb-4 pt-1 sm:grid-cols-2">
          <Part title="Class work" icon={<NotebookPen className="size-3.5" aria-hidden />}>
            <DiaryText item={item} part="work" />
          </Part>
          <Part title="Homework" icon={<BookOpenText className="size-3.5" aria-hidden />}>
            <DiaryText item={item} part="homework" />
          </Part>
        </div>
      )}
    </li>
  );
}

/** One teacher's day for the school to look at: a line per subject, closed until pressed, so a long class work or homework is read in full only when wanted. */
export function TeacherDayRows({ label, items }: { label: string; items: DayDiaryItem[] }) {
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[40rem]">
        <div aria-hidden className={`${columns} bg-surface-muted py-2.5 text-left text-xs font-bold uppercase tracking-wider text-foreground-muted`}>
          <span>Time</span>
          <span>Class</span>
          <span>Subject</span>
          <span>Status</span>
          <span />
        </div>
        <ul aria-label={label} className="divide-y divide-border">
          {items.map((i) => (
            <Row key={subjectKey(i)} item={i} />
          ))}
        </ul>
      </div>
    </div>
  );
}
