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
 * The periods of the day on a teacher's home, one line each: the time, the class and subject (with who they stand in for, or who takes theirs),
 * and whether its class work is written; **Write** opens the class diary's own window. Free periods and breaks are thin lines.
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
      <Button variant="outline" size="sm" aria-label={`Write ${label} ${item.subjectName}`} onClick={() => setWriting(item)}>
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
        <Skeleton className="h-64 rounded-xl" />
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
          <ul aria-label="Periods of the day" className="space-y-1.5">
            {rows.map((r) => {
              if (r.kind !== "period") {
                return (
                  <li key={`${r.start}-${r.kind}`} aria-label={r.label} className="flex items-center gap-3 px-3 py-0.5 text-xs text-foreground-muted">
                    <span className="h-px flex-1 bg-border" aria-hidden />
                    <span>{`${r.label} · ${r.start} to ${r.end}`}</span>
                    <span className="h-px flex-1 bg-border" aria-hidden />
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
                    "flex items-center gap-3 rounded-xl border px-3",
                    free ? "border-dashed border-border bg-surface-muted/50 py-1.5" : "border-border bg-surface py-2.5",
                    now && "border-primary! ring-2 ring-primary/30"
                  )}
                >
                  <span className="w-16 shrink-0 leading-tight">
                    <span className="block text-sm font-bold text-foreground">{r.start}</span>
                    <span className="block text-xs text-foreground-muted">{r.end}</span>
                  </span>
                  <span aria-hidden className={cn("w-1 self-stretch rounded-full", free ? "bg-success/40" : r.lessons.length === 0 ? "bg-warning" : "bg-primary")} />
                  <div className="min-w-0 flex-1">
                    {free ? (
                      <p className="text-sm font-semibold text-success">Free</p>
                    ) : r.lessons.length === 0 && duty ? (
                      <p className="text-sm font-semibold text-warning">{`Exam duty: ${duty.room}`}</p>
                    ) : (
                      r.lessons.map((l) => (
                        <div key={`${unitKeyOf(l)}:${l.subjectName}`} className="flex flex-wrap items-center justify-between gap-2">
                          <p className="min-w-0 text-sm">
                            <span className="font-bold text-foreground">{l.label}</span>
                            <span className="text-foreground-muted">{` · ${l.subjectName}${l.helper ? " · Helper" : ""}`}</span>
                            {l.inPlaceOf && <span className="block text-xs font-semibold text-warning">{`in place of ${l.inPlaceOf}`}</span>}
                            {l.takenBy && <span className="block text-xs font-semibold text-warning">{`${l.takenBy} takes it`}</span>}
                            {l.exam && <span className="block text-xs font-semibold text-primary">{`${l.exam}: no class`}</span>}
                            {duty && !l.exam && !l.takenBy && <span className="block text-xs font-semibold text-warning">{`Exam duty in ${duty.room} at this time`}</span>}
                          </p>
                          {state(l)}
                        </div>
                      ))
                    )}
                  </div>
                  {now && <Badge tone="primary">Now</Badge>}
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
