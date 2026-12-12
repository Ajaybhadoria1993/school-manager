import { UserRound } from "lucide-react";
import { AWAY_WORDS } from "../../constants/teachersAway";
import type { AwayToday, ExamDay, MyClassToday } from "../../types";
import { clock12, comeBy, weekdayDay } from "../../utils/exams";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";
import { periodNow } from "../../utils/timetable";
import { clockToMinutes, withoutArrival } from "../../utils/timings";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";

/**
 * Today in the class: each period with its subject and who is taking it (the substitute the school put in, where the teacher is away), the
 * one going on marked. A holiday, a day without classes or a full exam says so instead.
 */
export function TodayLessons({ today, exam, minutes, away }: { today: MyClassToday; exam?: ExamDay; minutes: number; /** Today's absent teachers by id. */ away?: ReadonlyMap<string, AwayToday> }) {
  const going = periodNow(today, minutes);
  // A period gone by is dimmed only while school is still on, so after school the day stays easy to read.
  const dimPast = today.date === todayInIndia() && today.slots.some((s) => s.period !== null && (clockToMinutes(s.end) ?? 0) > minutes);
  const examOnly = exam?.replacesLessons ? exam : undefined;

  return (
    <section aria-label="Today" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-section-heading">Today</h2>
        <span className="text-sm text-foreground-muted">{weekdayDay(today.date)}</span>
        {today.special && <Badge tone="warning">{today.special}</Badge>}
      </div>
      {today.off ? (
        <Card className="px-5 py-6 text-center text-sm text-foreground-muted">{today.off === "No classes today" ? today.off : `No classes today: ${today.off}`}</Card>
      ) : examOnly ? (
        <Card className="space-y-2 px-5 py-4">
          <p className="font-bold text-primary-deep">{`Exam today: ${examOnly.exams.map((e) => e.name).join(", ")}`}</p>
          {examOnly.reportTime && <p className="text-sm font-semibold text-foreground">{comeBy(examOnly.reportTime)}</p>}
          <ul className="space-y-1 text-sm text-foreground">
            {examOnly.papers.map((p) => (
              <li key={p.id}>{`${p.subject.name} · ${clock12(p.startTime)} to ${clock12(p.endTime)}`}</li>
            ))}
          </ul>
        </Card>
      ) : (
        // A strip in the order of the day: the periods share the row, a break stays narrow.
        <ul aria-label="Today's periods" className="flex flex-wrap items-stretch gap-2">
          {withoutArrival(today.slots).map((slot) => {
            const time = `${clock12(slot.start)} to ${clock12(slot.end)}`;
            if (slot.period === null) {
              return (
                <li key={slot.start} className="flex w-24 shrink-0 flex-col justify-center rounded-[var(--radius-card)] border border-dashed border-border bg-surface-muted/60 px-2.5 py-3 text-sm text-foreground-muted">
                  <span className="font-bold">{slot.label}</span>
                  <span className="text-xs">{time}</span>
                </li>
              );
            }
            const lessons = today.lessons.filter((l) => l.period === slot.period);
            const now = going === slot.period;
            const over = dimPast && (clockToMinutes(slot.end) ?? 0) <= minutes;
            return (
              <li
                key={slot.start}
                aria-label={slot.label}
                className={cn("min-w-[7rem] max-w-[14rem] flex-1 space-y-2 rounded-[var(--radius-card)] border border-border bg-surface px-3 py-3 shadow-card", now && "!border-primary ring-2 ring-primary/30", over && "opacity-60")}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-foreground-muted">{slot.label}</span>
                  {now && <Badge tone="primary">Now</Badge>}
                </div>
                <p className="text-xs text-foreground-muted">{time}</p>
                {lessons.length === 0 ? (
                  <p className="text-sm font-bold text-foreground-muted">Free</p>
                ) : (
                  lessons.map((l) => (
                    <div key={l.subjectId}>
                      <p className="font-bold text-foreground">{l.subjectName}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-sm text-foreground">
                        <UserRound className="size-4 shrink-0 text-primary" aria-hidden />
                        <span>{l.substitute?.name ?? l.teacherName ?? "No teacher"}</span>
                      </p>
                      {l.teacherId && away?.has(l.teacherId) && (
                        <Badge tone={AWAY_WORDS[away.get(l.teacherId)!].tone} className="mt-1">
                          {AWAY_WORDS[away.get(l.teacherId)!].word}
                        </Badge>
                      )}
                      {l.substitute && (
                        <p className="text-xs font-semibold text-warning">
                          {l.substitute.until ? `until ${clock12(l.substitute.until)}, then ${l.teacherName}` : `in place of ${l.teacherName}`}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
