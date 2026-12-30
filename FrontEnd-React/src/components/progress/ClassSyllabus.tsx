import { useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useGetTeachingProgressQuery } from "../../redux/api/classroomApi";
import type { SubjectProgress } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { shortDay } from "../../utils/calendar";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";
import { classKey, subjectKey } from "../../utils/teachingProgress";
import { chapterNow, chapterWords } from "../../utils/syllabus";
import { StudentAvatar } from "../students/StudentAvatar";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { ChapterBar } from "./ChapterBar";

const doneOf = (chapters: SubjectProgress["chapters"]) => chapters.filter((c) => c.done).length;

function Figure({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div className={cn("min-w-[6.5rem] flex-1 whitespace-nowrap rounded-xl px-4 py-2", className)}>
      <dt className="text-xs font-bold uppercase tracking-wide">{label}</dt>
      <dd className="text-2xl font-bold leading-tight">{value}</dd>
    </div>
  );
}

/** One subject in the list on the left; pressing it opens its chapters. */
function SubjectCard({ row, active, onPick }: { row: SubjectProgress; active: boolean; onPick: () => void }) {
  const total = row.chapters.length;
  const done = doneOf(row.chapters);
  return (
    <button
      type="button"
      aria-label={row.subjectName}
      aria-pressed={active}
      onClick={onPick}
      className={cn("flex w-full cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors", active ? "border-primary! bg-primary-soft" : "border-border bg-surface hover:bg-surface-muted")}
    >
      <StudentAvatar name={row.subjectName} seed={subjectKey(row)} size="sm" className="mt-0.5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate font-bold text-foreground">{row.subjectName}</span>
          <span className="truncate text-xs text-foreground-muted">{row.teacherName ?? "No teacher"}</span>
        </span>
        <span className={cn("block truncate text-sm", total === 0 ? "text-foreground-muted" : "font-semibold text-foreground")}>{chapterWords(chapterNow(row))}</span>
        {total > 0 && (
          <span className="mt-1 flex items-end gap-3">
            <ChapterBar done={done} total={total} words="done" className="flex-1" />
            <span className={cn("shrink-0 text-xs font-bold", done === total ? "text-success" : "text-warning")}>{`${total - done} left`}</span>
            {row.late > 0 && <Badge tone="danger" className="shrink-0">{`${row.late} late`}</Badge>}
          </span>
        )}
      </span>
    </button>
  );
}

/** The chosen subject's chapters, in the teacher's order, with the one going on marked. */
function ChapterPanel({ row }: { row: SubjectProgress }) {
  const total = row.chapters.length;
  const done = doneOf(row.chapters);
  const now = chapterNow(row);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-3 border-b border-border px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-section-heading">{row.subjectName}</h2>
            <p className="text-sm text-foreground-muted">{`${row.classLabel} · ${row.teacherName ?? "No teacher"}`}</p>
          </div>
          {total > 0 && <p className={cn("text-2xl font-bold", done === total ? "text-success" : "text-primary-deep")}>{`${Math.round((done / total) * 100)}%`}</p>}
        </div>
        {total > 0 && <ChapterBar done={done} total={total} words="chapters done" />}
      </div>
      {total === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-foreground-muted">{row.teacherName ? `${row.teacherName} has not written the syllabus yet` : "No teacher is given to this subject yet"}</p>
      ) : (
        <ol className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
          {row.chapters.map((c) => {
            const going = !c.done && now.kind === "going" && now.number === c.number;
            return (
              <li key={c.id} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5", going ? "border-primary! bg-primary-soft" : "border-border bg-surface")}>
                <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold", c.done ? "bg-success text-white" : going ? "bg-primary text-white" : "bg-surface-muted text-foreground-muted")}>
                  {c.done ? <Check className="size-4" /> : c.number}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">{c.name}</span>
                  {going && <span className="block text-xs font-bold text-primary-deep">Going on now</span>}
                </span>
                <Badge tone={c.done ? "success" : c.late ? "danger" : "neutral"} className="shrink-0">
                  {c.done ? (c.completedOn ? `Done ${shortDay(c.completedOn)}` : "Done") : c.late ? "Not done, late" : "Not done"}
                </Badge>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/**
 * Teacher Daily Report > Syllabus (2026-12-05, "Topics" until 2026-12-30): one class at a time (chosen from the dropdown, kept in the page's address), its subjects on
 * the left and the chosen subject's chapters beside them, so the page does not grow with the school. One read for the whole school.
 */
export function ClassSyllabus({ ofClass, onChange }: { ofClass: string; onChange: (patch: Record<string, string>) => void }) {
  const res = useGetTeachingProgressQuery(todayInIndia(), { refetchOnMountOrArgChange: true });
  // What is on screen stays there when a live update changes which class or subject would be picked by itself.
  const [pinnedClass, setPinnedClass] = useState("");
  const [pinnedSubject, setPinnedSubject] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const rows = res.data?.data.rows;
  if (!rows) {
    return res.isFetching ? <Skeleton className="h-64 rounded-2xl" /> : <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the syllabus."}</Card>;
  }
  if (rows.length === 0) return <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No subject is given to any class yet</Card>;

  // The server sends them in the school's class order.
  const classes = [...new Map(rows.map((r) => [classKey(r), r.classLabel])).entries()].map(([key, label]) => {
    const mine = rows.filter((r) => classKey(r) === key);
    return { key, label, rows: mine, chapters: mine.flatMap((r) => r.chapters) };
  });
  const shown = classes.find((c) => c.key === ofClass) ?? classes.find((c) => c.key === pinnedClass) ?? classes.find((c) => c.chapters.length > 0) ?? classes[0];
  if (shown.key !== pinnedClass) setPinnedClass(shown.key);
  const subject = shown.rows.find((r) => subjectKey(r) === pinnedSubject) ?? shown.rows.find((r) => r.chapters.length > 0) ?? shown.rows[0];
  if (subjectKey(subject) !== pinnedSubject) setPinnedSubject(subjectKey(subject));

  const at = classes.indexOf(shown);
  const done = doneOf(shown.chapters);
  const choose = (key: string) => onChange({ class: key });
  const pick = (row: SubjectProgress) => {
    setPinnedSubject(subjectKey(row));
    // On a narrow screen the chapters are under the list.
    if (window.matchMedia?.("(max-width: 1023px)").matches) panel.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Button variant="outline" aria-label="Previous class" disabled={at === 0} onClick={() => choose(classes[at - 1].key)} className="shrink-0 px-3">
              <ChevronLeft aria-hidden className="size-4" />
            </Button>
            <div className="min-w-0 flex-1 sm:w-72 sm:flex-none">
              <Select
                id="syllabus-class"
                aria-label="Choose a class"
                value={shown.key}
                options={classes.map((c) => ({ value: c.key, label: c.chapters.length ? `${c.label} · ${doneOf(c.chapters)} of ${c.chapters.length} done` : `${c.label} · no syllabus` }))}
                onChange={(key) => key && choose(key)}
              />
            </div>
            <Button variant="outline" aria-label="Next class" disabled={at === classes.length - 1} onClick={() => choose(classes[at + 1].key)} className="shrink-0 px-3">
              <ChevronRight aria-hidden className="size-4" />
            </Button>
          </div>
          <section aria-label="About the syllabus" className="w-full md:w-auto">
            <dl className="flex flex-wrap gap-2">
              <Figure label="Chapters" value={shown.chapters.length} className="bg-primary-soft text-primary-deep" />
              <Figure label="Done" value={done} className="bg-success-soft text-success" />
              <Figure label="Left" value={shown.chapters.length - done} className="bg-warning-soft text-warning" />
              <Figure label="No syllabus" value={shown.rows.filter((r) => r.chapters.length === 0).length} className="bg-surface-muted text-foreground-muted" />
            </dl>
          </section>
        </div>
        {shown.chapters.length > 0 && <ChapterBar done={done} total={shown.chapters.length} words={`chapters done in ${shown.label}`} />}
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <Card className="p-2 lg:col-span-2">
          <ul aria-label={`Subjects of ${shown.label}`} className="space-y-2 lg:max-h-[max(26rem,calc(100vh-28rem))] lg:overflow-y-auto">
            {shown.rows.map((r) => (
              <li key={subjectKey(r)}>
                <SubjectCard row={r} active={r === subject} onPick={() => pick(r)} />
              </li>
            ))}
          </ul>
        </Card>
        <div ref={panel} className="scroll-mt-20 lg:col-span-3">
          <section
            aria-label={`Syllabus of ${shown.label} ${subject.subjectName}`}
            className="flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card lg:max-h-[max(27rem,calc(100vh-27rem))]"
          >
            <ChapterPanel key={subjectKey(subject)} row={subject} />
          </section>
        </div>
      </div>
    </div>
  );
}
