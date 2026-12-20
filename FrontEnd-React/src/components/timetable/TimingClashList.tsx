import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, TriangleAlert, UserRoundPen } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { DAY_NAMES } from "../../constants/timetable";
import { useChangeLessonTeacherMutation } from "../../redux/api/timetableApi";
import type { ClashLesson, TimingClash } from "../../types";
import { clock12 } from "../../utils/clock";
import { cn } from "../../utils/helpers";
import { useSave } from "../classes/useSave";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";

interface Picked {
  clash: TimingClash;
  lesson: ClashLesson;
}

const unitAndPeriod = (l: ClashLesson) => `${l.classId}|${l.sectionId}|${l.week}|${l.period}|${l.subjectId}`;
const meet = (a: ClashLesson, b: ClashLesson) => a.start < b.end && b.start < a.end;

/**
 * What is left after `lesson` of `clash` was given to `teacherId`: its clashes go, and that teacher is no longer offered for a lesson of the
 * same day at hours that meet it (in the same week, or in Week 1, which other weeks follow).
 */
function afterChange(clashes: TimingClash[], clash: TimingClash, lesson: ClashLesson, teacherId: string): TimingClash[] {
  const fixed = unitAndPeriod(lesson);
  const near = (c: TimingClash) => c.day === clash.day && c.year === clash.year;
  const taken = (l: ClashLesson) => !!l.free && meet(l, lesson) && (l.week === lesson.week || l.week === 1 || lesson.week === 1);
  return clashes
    .filter((c) => !(near(c) && c.lessons.some((l) => unitAndPeriod(l) === fixed)))
    .map((c) => (!near(c) ? c : { ...c, lessons: c.lessons.map((l) => (taken(l) ? { ...l, free: l.free!.filter((t) => t.id !== teacherId) } : l)) }));
}

/** What the problem is, in one sentence: who (or which room), the two classes and the minutes they share. */
function problemOf({ code, who, lessons }: TimingClash): string {
  const from = lessons.reduce((late, l) => (l.start > late ? l.start : late), lessons[0].start);
  const to = lessons.reduce((early, l) => (l.end < early ? l.end : early), lessons[0].end);
  const classes = lessons.map((l) => l.label).join(" and ");
  const what = code === "ROOM_BUSY" ? `${who} would be used by ${classes} together` : `${who} would be in ${classes} together`;
  return `${what}, from ${clock12(from)} to ${clock12(to)}.`;
}

/** What to do about it: the classes whose teacher can be changed here, else what is left to do. */
function fixOf({ lessons }: TimingClash): string {
  const open = lessons.filter((l) => l.free && l.free.length > 0);
  if (open.length === 0) return "change one class's period in its Timetable, or keep a different school timing.";
  return `give ${open.map((l) => `${l.label} (Period ${l.period})`).join(" or ")} another teacher.`;
}

/** The teachers free for one period, one to be picked. */
function TeacherPicker({ clash, lesson, onClose, onDone }: Picked & { onClose: () => void; onDone: (teacherId: string) => void }) {
  const { day } = clash;
  const { push } = useToast();
  const [change] = useChangeLessonTeacherMutation();
  const [teacherId, setTeacherId] = useState("");
  const { busy, error, run } = useSave(onClose);
  const save = () =>
    run(async () => {
      await change({ classId: lesson.classId!, sectionId: lesson.sectionId, week: lesson.week, day, period: lesson.period!, subjectId: lesson.subjectId!, teacherId }).unwrap();
      push("success", `${lesson.label}: teacher changed`);
      onDone(teacherId);
    });
  return (
    <AppModal
      title="Change teacher"
      icon={UserRoundPen}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <HeroButton variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </HeroButton>
          <HeroButton variant="primary" isPending={busy} isDisabled={!teacherId} onPress={() => void save()}>
            Save
          </HeroButton>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm font-semibold text-foreground">
          {lesson.label} · {lesson.week > 1 ? `Week ${lesson.week} · ` : ""}
          {DAY_NAMES[day]} · Period {lesson.period} · {lesson.subjectName}
        </p>
        <p className="text-xs text-foreground-muted">Only this period changes, and it is saved to the timetable now.</p>
        <div role="radiogroup" aria-label="Free teachers" className="max-h-72 space-y-1.5 overflow-y-auto">
          {lesson.free?.map((t) => (
            <label key={t.id} className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm font-semibold text-foreground", teacherId === t.id ? "border-primary bg-primary-soft" : "border-border bg-surface hover:border-primary/40")}>
              <input type="radio" name="free-teacher" className="size-4 accent-primary" checked={teacherId === t.id} onChange={() => setTeacherId(t.id)} />
              {t.name}
            </label>
          ))}
        </div>
        <ModalError message={error ? error.message : null} />
      </div>
    </AppModal>
  );
}

/**
 * The teachers a change of the timings would put in two places (2026-12-19, owner): every clash with its two lessons, each with **Change
 * teacher** (only teachers free then) and a way to the class's timetable (on the lesson's own week), opened in a new tab so what is typed here stays. A clash that is fixed
 * leaves the list (`left`, kept by the page: `useClashesLeft`); with none left, the save (`saveLabel`) is pressed again, and the server checks
 * everything once more. `more` are clashes the server did not list: they come with that next save.
 */
export function TimingClashList({ left, more, onLeft, saveLabel, cancelLabel }: { left: TimingClash[]; more: number; onLeft: (left: TimingClash[]) => void; saveLabel: string; cancelLabel: string }) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const top = useRef<HTMLElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, []);

  return (
    <section ref={top} aria-label="Teacher clashes" className="space-y-3">
      {left.length === 0 ? (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-success-line bg-success-soft px-4 py-3 text-sm font-semibold text-success">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden />
          {more > 0 ? `These are fixed. ${more} more ${more === 1 ? "clash is" : "clashes are"} left: press ${saveLabel} to see them.` : `All clashes are fixed. Press ${saveLabel}.`}
        </p>
      ) : (
        <>
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
            <div className="min-w-0 space-y-1">
              <p className="font-bold text-danger">
                Not saved: {left.length + more} {left.length + more === 1 ? "clash" : "clashes"}. One teacher would have two classes at the same time.
              </p>
              {more > 0 && (
                <p className="font-medium text-foreground">
                  {left.length} {left.length === 1 ? "is" : "are"} shown here. The other {more} come after you press {saveLabel}.
                </p>
              )}
              <p className="font-medium text-foreground">
                How to fix: in each box below, give one of the two classes another teacher. Then press {saveLabel}. To keep the old timing, press {cancelLabel}.
              </p>
            </div>
          </div>
          {left.map((clash) => (
            <div
              key={`${clash.year}|${clash.week}|${clash.day}|${clash.who}|${clash.lessons.map(unitAndPeriod).join("~")}|${clash.lessons.map((l) => l.label).join("~")}`}
              role="group"
              aria-label={`${DAY_NAMES[clash.day]}: ${clash.who}${clash.week > 1 ? `, Week ${clash.week}` : ""}${clash.year ? `, ${clash.year}` : ""}`}
              className="overflow-hidden rounded-xl border border-border bg-surface"
            >
              <p className="border-b border-border bg-surface-muted/60 px-4 py-2 text-sm font-bold text-foreground">
                {clash.year ? `${clash.year} · ` : ""}
                {clash.week > 1 ? `Week ${clash.week} · ` : ""}
                {DAY_NAMES[clash.day]} · {clash.who}
              </p>
              <div className="space-y-1 border-b border-border px-4 py-2.5 text-sm">
                <p className="text-danger">
                  <span className="font-bold">Problem:</span> {problemOf(clash)}
                </p>
                <p className="text-success">
                  <span className="font-bold">Fix:</span> {fixOf(clash)}
                </p>
              </div>
              <ul className="divide-y divide-border">
                {clash.lessons.map((lesson, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="text-sm font-bold text-foreground">{lesson.label}</p>
                      <p className="text-xs tabular-nums text-foreground-muted">
                        {lesson.period ? `Period ${lesson.period} · ` : ""}
                        {lesson.subjectName} · {clock12(lesson.start)} – {clock12(lesson.end)}
                      </p>
                    </div>
                    {lesson.free && lesson.free.length === 0 && <span className="text-xs font-medium text-foreground-muted">No teacher is free then</span>}
                    {lesson.free && lesson.free.length > 0 && (
                      <Button size="sm" variant="outline" aria-label={`Change teacher of ${lesson.label}, period ${lesson.period}`} onClick={() => setPicked({ clash, lesson })}>
                        Change teacher
                      </Button>
                    )}
                    {lesson.classId && !(clash.year && !lesson.sectionId) && (
                      <a
                        href={`/school/timetable?class=${lesson.classId}${lesson.sectionId ? `&section=${lesson.sectionId}` : ""}${lesson.week > 1 ? `&week=${lesson.week}` : ""}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${lesson.label}'s timetable`}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-primary-deep hover:underline"
                      >
                        Timetable
                        <ExternalLink className="size-3.5" aria-hidden />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
      {picked && (
        <TeacherPicker
          clash={picked.clash}
          lesson={picked.lesson}
          onClose={() => setPicked(null)}
          onDone={(teacherId) => onLeft(afterChange(left, picked.clash, picked.lesson, teacherId))}
        />
      )}
    </section>
  );
}
