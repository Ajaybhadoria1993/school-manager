import { useState } from "react";
import { Link } from "react-router";
import { BookOpen, NotebookPen } from "lucide-react";
import { useMinutesNow } from "../../../hooks/useMinutesNow";
import type { DayDiaryItem, MyLesson, MyWeek } from "../../../types";
import { weekdayDay } from "../../../utils/exams";
import { cn } from "../../../utils/helpers";
import { diaryOf, dutyIn, unitKeyOf } from "../../../utils/teacherDay";
import { periodNow } from "../../../utils/timetable";
import { withoutArrival } from "../../../utils/timings";
import { DayExams } from "../../classwork/DayExams";
import { DiaryWriteDialog } from "../../classwork/DiaryPanel";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { useResultModal } from "../../ui/ResultModal";
import { Skeleton } from "../../ui/Skeleton";
import { DashCard } from "../school/DashCard";

const nothing = (words: string) => <p className="rounded-xl bg-surface-muted/60 px-4 py-8 text-center text-sm text-foreground-muted">{words}</p>;

/**
 * The periods of the day on a teacher's home, small cards side by side like the Time table's Today (2026-12-04; they were one long line each): the
 * period and its time, the class and subject (with who they stand in for, or who takes theirs), and whether its class work is written; **Write**
 * opens the class diary's own window.
 */
export function DayPeriods({
  date,
  today,
  day,
  loading,
  error,
  diary,
  canWrite,
}: {
  date: string;
  today: string;
  day: MyWeek["today"] | undefined;
  loading: boolean;
  /** Why the periods could not be read, in the server's words. */
  error: string | null;
  diary: readonly DayDiaryItem[];
  /** They may write class work (and the day is not one to come). */
  canWrite: boolean;
}) {
  const minutes = useMinutesNow();
  const [writing, setWriting] = useState<DayDiaryItem | null>(null);
  const result = useResultModal();
  const rows = day ? withoutArrival(day.rows) : [];
  const going = day && date === today ? periodNow({ date: day.date, slots: day.rows }, minutes) : null;
  const noClasses = day?.holiday ? `Holiday: ${day.holiday}` : day?.off ? "You do not come on this day" : rows.every((r) => r.lessons.length === 0) ? "No classes on this day" : null;

  // Expected that day and not written, with no period of the day to hang on (its class's week is not published, say).
  const unplaced = diary.filter((i) => i.due && !i.entry && !rows.some((r) => r.lessons.some((l) => diaryOf([i], l))));

  const writeButton = (item: DayDiaryItem, label: string) =>
    canWrite && item.canWrite ? (
      <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" aria-label={`Write ${label} ${item.subjectName}`} onClick={() => setWriting(item)}>
        <NotebookPen className="size-4" aria-hidden />
        Write
      </Button>
    ) : null;

  const state = (lesson: MyLesson) => {
    // A helper writes nothing; a period of a class writing an exam is not held.
    if (lesson.helper || lesson.exam) return null;
    const item = diaryOf(diary, lesson);
    if (!item) return null;
    return item.entry ? <Badge tone="success">Written</Badge> : writeButton(item, lesson.label);
  };

  return (
    <DashCard
      title="Periods"
      description={weekdayDay(date)}
      icon={<BookOpen className="size-4" />}
      aside={
        <Link to="/class-timetable" className="text-primary hover:text-primary-deep">
          Time table →
        </Link>
      }
    >
      {loading ? (
        <Skeleton className="h-20 rounded-xl" />
      ) : !day ? (
        nothing(error ?? "Could not load your periods.")
      ) : noClasses ? (
        <div className="space-y-3">
          {/* A duty on a day with no class of theirs is still theirs. */}
          <DayExams exams={day.exams} duties={day.duties} />
          {nothing(noClasses)}
        </div>
      ) : (
        <div className="space-y-3">
          <DayExams exams={day.exams} duties={day.duties} />
          <ul aria-label="Periods of the day" className="flex flex-wrap items-stretch gap-2">
            {rows.map((r) => {
              const time = `${r.start} to ${r.end}`;
              if (r.kind !== "period") {
                return (
                  <li key={`${r.start}-${r.kind}`} aria-label={r.label} className="flex shrink-0 flex-col justify-center rounded-lg border border-dashed border-border bg-surface-muted/60 px-2.5 py-1.5 text-foreground-muted">
                    <span className="text-xs font-bold">{r.label}</span>
                    <span className="text-[11px]">{time}</span>
                  </li>
                );
              }
              const duty = dutyIn(r, day.duties);
              const free = r.lessons.length === 0 && !duty;
              const now = going !== null && r.period === going;
              return (
                <li
                  key={r.start}
                  aria-label={r.label}
                  className={cn(
                    "min-w-[8.5rem] max-w-[14rem] flex-1 space-y-0.5 rounded-lg border px-2.5 py-1.5",
                    free ? "border-success-line bg-success-soft" : r.lessons.length === 0 ? "border-warning-line bg-warning-soft" : "border-border bg-surface",
                    now && "border-primary! ring-2 ring-primary/30"
                  )}
                >
                  <div className="flex flex-wrap items-baseline gap-x-1.5 text-[11px] text-foreground-muted">
                    <span className="font-bold uppercase tracking-wide">{r.label}</span>
                    <span>{time}</span>
                    {now && <Badge tone="primary" className="ml-auto h-4 px-1.5 text-[10px]">Now</Badge>}
                  </div>
                  {free ? (
                    <p className="text-sm font-bold text-success">Free</p>
                  ) : r.lessons.length === 0 && duty ? (
                    <p className="text-sm font-bold text-warning">{`Exam duty: ${duty.room}`}</p>
                  ) : (
                    r.lessons.map((l) => (
                      <div key={`${unitKeyOf(l)}:${l.subjectName}`} className="space-y-1 leading-tight">
                        <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm">
                          <span className="font-bold text-foreground">{l.label}</span>
                          <span className="text-foreground-muted">{`${l.subjectName}${l.helper ? " · Helper" : ""}`}</span>
                        </p>
                        {l.inPlaceOf && <p className="text-xs font-semibold text-warning">{`in place of ${l.inPlaceOf}`}</p>}
                        {l.takenBy && <p className="text-xs font-semibold text-warning">{`${l.takenBy} takes it`}</p>}
                        {l.exam && <p className="text-xs font-semibold text-primary">{`${l.exam}: no class`}</p>}
                        {duty && !l.exam && !l.takenBy && <p className="text-xs font-semibold text-warning">{`Exam duty in ${duty.room} at this time`}</p>}
                        {state(l)}
                      </div>
                    ))
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {unplaced.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-foreground-muted">Also to write</p>
          <ul aria-label="Also to write" className="space-y-1.5">
            {unplaced.map((i) => (
              <li key={`${i.classId}:${i.sectionId ?? ""}:${i.subjectId}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
                <p className="min-w-0 text-sm">
                  <span className="font-bold text-foreground">{i.classLabel}</span>
                  <span className="text-foreground-muted">{` · ${i.subjectName}`}</span>
                </p>
                {writeButton(i, i.classLabel)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {writing && (
        <DiaryWriteDialog
          day={{ label: writing.classLabel, date }}
          subject={writing}
          classId={writing.classId}
          sectionId={writing.sectionId}
          onClose={() => setWriting(null)}
          onSaved={() => {
            setWriting(null);
            result.done("Diary saved", `${writing.subjectName} of ${writing.classLabel}: the parents of the class see it now.`);
          }}
        />
      )}
      {result.modal}
    </DashCard>
  );
}
