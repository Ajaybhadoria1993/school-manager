import { clock12 } from "../../../utils/clock";
import { useState } from "react";
import { Link } from "react-router";
import { BookOpen, Check, Clock3, NotebookPen } from "lucide-react";
import { useMinutesNow } from "../../../hooks/useMinutesNow";
import type { DayDiaryItem, MyLesson, MyWeek } from "../../../types";
import { weekdayDay } from "../../../utils/exams";
import { cn } from "../../../utils/helpers";
import { dayNow, diaryOf, dutyIn, holds, inWords, unitKeyOf } from "../../../utils/teacherDay";
import { clockToMinutes, withoutArrival } from "../../../utils/timings";
import { DayExams } from "../../classwork/DayExams";
import { DiaryWriteDialog } from "../../classwork/DiaryPanel";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { useResultModal } from "../../ui/ResultModal";
import { Skeleton } from "../../ui/Skeleton";
import { DashCard } from "../school/DashCard";

const nothing = (words: string) => <p className="rounded-xl bg-surface-muted/60 px-4 py-8 text-center text-sm text-foreground-muted">{words}</p>;

const CARD = "flex min-w-[7rem] max-w-[14rem] flex-1 flex-col rounded-xl border px-2 py-2.5";
const FOCUS_CARD = "border-primary! bg-primary-soft/50 ring-2 ring-primary/25";
const HATCH = "bg-[repeating-linear-gradient(135deg,var(--surface-muted)_0_7px,transparent_7px_14px)]";

type Mark = "done" | "now" | "next" | null;

/** A period card's first lines: the period with Done, Now or Next beside it, and its time under it. */
function CardHead({ label, time, mark }: { label: string; time: string; mark: Mark }) {
  return (
    <div className="text-[11px] text-foreground-muted">
      <div className="flex flex-wrap items-center justify-between gap-x-1">
        <span className="whitespace-nowrap font-bold uppercase">{label}</span>
        {mark === "done" && (
          <span className="flex items-center gap-0.5 font-bold text-success">
            <Check className="size-3" aria-hidden />
            Done
          </span>
        )}
        {(mark === "now" || mark === "next") && <Badge tone="primary" className="h-4 border-primary! bg-primary px-1.5 text-[10px] text-primary-foreground">{mark === "now" ? "Now" : "Next"}</Badge>}
      </div>
      <span>{time}</span>
    </div>
  );
}

/**
 * The periods of the day on a teacher's home, small cards side by side like the Time table's Today (2026-12-04; they were one long line each): the
 * period and its time, the class and subject (with who they stand in for, or who takes theirs), and whether its class work is written; **Write**
 * opens the class diary's own window. The free periods that run to the end of the day are one card (2026-12-05). On today a line on top
 * says what is going on and what is next, and the cards are marked Done, Now and Next.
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
  const noClasses = day?.holiday ? `Holiday: ${day.holiday}` : day?.off ? "You do not come on this day" : rows.every((r) => r.lessons.length === 0) ? "No classes on this day" : null;

  // Expected that day and not written, with no period of the day to hang on (its class's week is not published, say).
  const unplaced = diary.filter((i) => i.due && !i.entry && !rows.some((r) => r.lessons.some((l) => diaryOf([i], l))));

  const writeButton = (item: DayDiaryItem, label: string, main = false, className = "") =>
    canWrite && item.canWrite && !item.locked ? (
      <Button variant={main ? "primary" : "outline"} size="sm" className={cn("h-8 px-2.5 text-xs", className)} aria-label={`Write ${label} ${item.subjectName}`} onClick={() => setWriting(item)}>
        <NotebookPen className="size-4" aria-hidden />
        Write
      </Button>
    ) : null;

  // Only today has a "now": what is going on, what is next, and what is behind.
  const live = day && date === today && day.date === today ? dayNow(rows, minutes) : null;
  const over = (r: (typeof rows)[number]) => !!live && holds(r) && (clockToMinutes(r.end) ?? 0) <= minutes;
  // The one card to look at: the lesson going on, else their next one.
  const focus = live ? (live.now && holds(live.now) ? live.now : live.next) : null;
  const markOf = (r: (typeof rows)[number]): Mark => (!live ? null : live.now === r ? "now" : live.next === r ? "next" : over(r) ? "done" : null);

  const lessonWords = (r: (typeof rows)[number]) =>
    r.lessons
      .filter((l) => !l.exam && !l.takenBy)
      .map((l) => `${l.label} ${l.subjectName}`)
      .join(", ");
  const nowWords = () => {
    const r = live?.now;
    if (!r) return null;
    if (r.kind !== "period") return `${r.label} now`;
    if (holds(r)) return `${r.label} now: ${lessonWords(r)}`;
    if (r.lessons.length > 0) return `${r.label} now`;
    return dutyIn(r, day?.duties) ? "Exam duty now" : "Free now";
  };
  const nextWords = live?.next ? `Next: ${live.next.label}, ${lessonWords(live.next)} at ${clock12(live.next.start)} (${inWords(live.inMinutes ?? 0)})` : live?.over ? "No more classes today" : null;
  const said = [nowWords(), nextWords].filter((w): w is string => !!w);

  const state = (lesson: MyLesson, main: boolean) => {
    // A helper writes nothing; a period of a class writing an exam is not held.
    if (lesson.helper || lesson.exam) return null;
    const item = diaryOf(diary, lesson);
    if (!item) return null;
    return item.entry ? <Badge tone="success" className="w-full justify-center">Written</Badge> : writeButton(item, lesson.label, main, "w-full");
  };

  // The free tail: from the first free period after the last busy one. Two or more become one card, the breaks between them with it.
  const isFree = (r: (typeof rows)[number]) => r.kind === "period" && r.lessons.length === 0 && !dutyIn(r, day?.duties);
  const afterBusy = rows.reduce((next, r, i) => (r.kind === "period" && !isFree(r) ? i + 1 : next), 0);
  const tail = rows.slice(afterBusy).filter(isFree);
  const rest = tail.length > 1 ? { first: tail[0], last: tail[tail.length - 1] } : null;
  const restFrom = rest ? rows.indexOf(rest.first) : rows.length;
  const restTo = rest ? rows.indexOf(rest.last) : rows.length;

  const card = (r: (typeof rows)[number]) => {
    const time = `${clock12(r.start)} to ${clock12(r.end)}`;
    if (r.kind !== "period") {
      const now = live?.now === r;
      return (
        <li
          key={`${r.start}-${r.kind}`}
          aria-label={r.label}
          className={cn("flex w-[5.25rem] shrink-0 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center", now ? "border-warning! bg-warning-soft text-warning" : cn("border-dashed border-border text-foreground-muted", HATCH))}
        >
          {now && <Badge tone="warning" className="h-4 border-orange! bg-orange px-1.5 text-[10px] text-navy">Now</Badge>}
          <span className="text-xs font-bold">{r.label}</span>
          <span className="text-[11px]">{time}</span>
        </li>
      );
    }
    const duty = dutyIn(r, day?.duties);
    const free = isFree(r);
    const main = focus === r;
    return (
      <li
        key={r.start}
        aria-label={r.label}
        className={cn(CARD, free ? "border-success-line! bg-success-soft" : r.lessons.length === 0 ? "border-warning-line! bg-warning-soft" : over(r) ? "border-border bg-surface-muted/50" : "border-border bg-surface", main && FOCUS_CARD)}
      >
        <CardHead label={r.label} time={time} mark={markOf(r)} />
        <div className="mt-2 flex flex-1 flex-col gap-3">
          {free ? (
            <p className="text-base font-bold text-success">Free</p>
          ) : r.lessons.length === 0 && duty ? (
            <p className="text-sm font-bold text-warning">{`Exam duty: ${duty.room}`}</p>
          ) : (
            r.lessons.map((l) => (
              <div key={`${unitKeyOf(l)}:${l.subjectName}`} className="flex flex-1 flex-col leading-tight">
                <p className="text-base font-bold text-foreground">{`${l.subjectName}${l.helper ? " · Helper" : ""}`}</p>
                <p className="mt-0.5 text-xs text-foreground-muted">{l.label}</p>
                {l.inPlaceOf && <p className="mt-1 text-xs font-semibold text-warning">{`in place of ${l.inPlaceOf}`}</p>}
                {l.takenBy && <p className="mt-1 text-xs font-semibold text-warning">{`${l.takenBy} takes it`}</p>}
                {l.exam && <p className="mt-1 text-xs font-semibold text-primary">{`${l.exam}: no class`}</p>}
                {duty && !l.exam && !l.takenBy && <p className="mt-1 text-xs font-semibold text-warning">{`Exam duty in ${duty.room} at this time`}</p>}
                <div className="mt-auto pt-2 empty:hidden">{state(l, main)}</div>
              </div>
            ))
          )}
        </div>
      </li>
    );
  };

  const restCard = () => {
    if (!rest) return null;
    const label = `${rest.first.label} to ${rest.last.label.replace(/^Period\s+/, "")}`;
    const mark: Mark = live?.now && tail.includes(live.now) ? "now" : null;
    return (
      <li aria-label={label} className={cn(CARD, "border-success-line! bg-success-soft", mark && FOCUS_CARD)}>
        <CardHead label={label} time={`${clock12(rest.first.start)} to ${clock12(rest.last.end)}`} mark={mark} />
        <p className="mt-2 flex flex-1 items-center text-base font-bold text-success">No class assigned</p>
      </li>
    );
  };

  return (
    <DashCard
      title="Periods"
      description={weekdayDay(date)}
      icon={<BookOpen className="size-4" />}
      aside={
        <Link to="/class-timetable" className="text-primary hover:text-primary-deep">
          My periods →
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
          {said.length > 0 && (
            <div role="group" aria-label="Now and next" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-warning-soft px-3 py-2 text-sm text-foreground">
              <Clock3 className="size-4 shrink-0 text-warning" aria-hidden />
              {said.map((words, i) => (
                <span key={words} className={i === 0 ? "font-bold" : "text-foreground-secondary"}>
                  {i > 0 && <span aria-hidden className="hidden sm:inline">· </span>}
                  {words}
                </span>
              ))}
            </div>
          )}
          <ul aria-label="Periods of the day" className="flex flex-wrap items-stretch gap-2">
            {rows.slice(0, restFrom).map(card)}
            {restCard()}
            {/* Whatever closes the day after the last free period (a break) stays. */}
            {rows.slice(restTo + 1).map(card)}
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
