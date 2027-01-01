import { useState } from "react";
import { UserRoundCog } from "lucide-react";
import { Button } from "@heroui/react";
import { DAY_SHORT } from "../../constants/timetable";
import { useDaysOff } from "../../hooks/useDaysOff";
import { datesByWeek, dayAndMonth } from "../../utils/teacherChange";
import { cn } from "../../utils/helpers";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";

export type TeacherScope = "always" | "period" | "week" | "all" | "day";

/** A week with a timetable of its own, as it is in this period (2026-12-25): what it has there, and whether the new teacher has another class then. */
export interface OwnWeekNote {
  week: number;
  /** "English · Esha Saxena", or null for nothing. */
  now: string | null;
  /** "Bharat Jain is teaching Class 2 (Science) then", or null. */
  busy: string | null;
}

/** "Mon, 28 Dec". */
const dateChip = (date: string) => `${DAY_SHORT[new Date(`${date}T00:00:00Z`).getUTCDay() || 7]}, ${dayAndMonth(date)}`;

/**
 * A period that has its teacher is given to another (2026-12-10, the owner: "ek din ke liye ya har week, aur is subject ka main teacher kaun hai"):
 * for how long. Two answers since 2026-12-26 (the owner: "dono mein ek jaisa rahe aur zyada option nahi: aaj se Asha karegi, aur sirf 28 ke liye,
 * 28 ke saath multiple date bhi choose kar paun, jab jo period ho wahi date aaye"), the same in the class timetable and on the teacher's page:
 * **From now on** (the subject becomes theirs, all its periods), or **only on the dates chosen** (the period's days to come, under
 * Week 1 to Week 4, 2027-01-01; the timetable stays as it is). Nothing changes until the school answers; Cancel leaves it as it was.
 */
export function TeacherChangeDialog({
  teacherName,
  subjectName,
  mainName,
  classLabel,
  periodText,
  ownWeeks = [],
  takeBack = null,
  dates,
  busy,
  error,
  onChoose,
  onClose,
  alwaysNote = null,
  step = null,
  given = [],
  startOn = null,
  classId,
  isMain = false,
}: {
  /** The class: its days without school are said on the dates and cannot be chosen (2027-01-01). */
  classId: string;
  /** The teacher is the subject's main teacher already, and only takes its periods back from another one. */
  isMain?: boolean;
  /**
   * The dates of these that were given to a teacher for that day already (2026-12-26, the owner: "naam aur peeli line dikhao"): said on the
   * date, and in a line when chosen (that teacher loses it). `mine`: it is this teacher's already (nothing to do).
   */
  given?: { date: string; teacherName: string; mine: boolean }[];
  teacherName: string;
  subjectName: string;
  /** The subject's main teacher in this class, or none yet. */
  mainName: string | null;
  /** "Class 3": "From now on, all English periods of Class 3". */
  classLabel: string;
  /** "Monday, Period 8": said of the weeks with a timetable of their own. */
  periodText: string;
  /** The weeks with a timetable of their own (2026-12-25): what they have in this period, and whether the teacher has another class then. */
  ownWeeks?: OwnWeekNote[];
  /**
   * A date was refused because another class has this teacher that day through a one-day change (2026-12-25, the owner: "button do"): the way
   * to keep them here, by taking that change back (that class's period goes back to its own teacher that day).
   */
  takeBack?: { text: string; onKeep: () => void } | null;
  /** The dates that can be chosen (the period's days to come), or none when they cannot (a timetable that is not published, an empty period). */
  dates: string[];
  /** The date of the week on screen, chosen to begin with when it is free; else the first free one is. */
  startOn?: string | null;
  busy: boolean;
  error: string | null;
  /** Under From now on: the weeks with a timetable of their own that it fills too, and what it would bring at a time the teacher is busy. */
  alwaysNote?: string | null;
  /** "1 of 2" when the Assign class form asks about more than one row (2026-12-26). */
  step?: string | null;
  /** `freeWeeks`: the weeks where the teacher is to be taken out of the other class that has them then; `chosen`: the dates of "day". */
  onChoose: (scope: TeacherScope, freeWeeks: number[], chosen: string[]) => void;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<TeacherScope | null>(null);
  const [freeing, setFreeing] = useState(true);
  const givenOn = (d: string) => given.find((g) => g.date === d);
  // The date of the week on screen starts chosen, else the first free one; one given to someone already is chosen only on purpose.
  // Worked out until a date is clicked, as the holidays can be read a moment after the window opens; a holiday is never chosen.
  const offOn = useDaysOff(classId, dates.length === 0);
  const [picked, setPicked] = useState<string[] | null>(null);
  const free = dates.filter((d) => !givenOn(d) && !offOn(d));
  const chosen = picked ? picked.filter((d) => !offOn(d)) : startOn && free.includes(startOn) ? [startOn] : free.slice(0, 1);
  const losing = chosen.map((d) => ({ d, g: givenOn(d) })).filter((x) => x.g && !x.g.mine);
  const busyWeeks = scope === "always" ? ownWeeks.filter((w) => w.busy) : [];
  const options: { value: TeacherScope; label: string; note: string }[] = [
    { value: "always", label: `From now on, all ${subjectName} periods of ${classLabel}`, note: isMain ? `${teacherName} takes all ${subjectName} periods.` : `${subjectName} becomes ${teacherName}'s.` },
    ...(dates.length > 0
      ? [{ value: "day" as const, label: "Only on the dates I choose", note: `Only those days${mainName && !isMain ? `; ${subjectName} stays ${mainName}'s` : ""} and the timetable stays as it is.` }]
      : []),
  ];
  const noDate = scope === "day" && chosen.length === 0;

  return (
    <AppModal
      title={`How long will ${teacherName} teach?`}
      icon={UserRoundCog}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" onPress={() => scope && onChoose(scope, freeing ? busyWeeks.map((w) => w.week) : [], [...chosen].sort())} isDisabled={!scope || busy || noDate}>
            OK
          </Button>
        </>
      }
    >
      {step && <p className="text-xs font-bold text-primary-deep">{step}</p>}
      <p className="text-sm text-foreground-muted">
        Main teacher of {subjectName}: <strong className="text-foreground">{mainName ?? "not set"}</strong>
      </p>
      <div role="radiogroup" aria-label="How long" className="space-y-2">
        {options.map((o) => (
          <div key={o.value} className="rounded-xl border border-border p-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
              <input type="radio" name="teacher-scope" className="size-4 accent-primary" checked={scope === o.value} onChange={() => setScope(o.value)} />
              {o.label}
            </label>
            <p className="mt-1 ml-6.5 text-xs text-foreground-muted">{o.note}</p>
            {o.value === "always" && alwaysNote && <p className="mt-1.5 ml-6.5 text-xs font-medium text-warning">{alwaysNote}</p>}
            {o.value === "day" && scope === "day" && (
              <div role="group" aria-label="Dates" className="mt-2 ml-6.5 flex flex-wrap gap-x-3 gap-y-2.5">
                {datesByWeek(dates).map((w) => (
                  <div key={w.monday}>
                    <p className="pb-1 text-[11px] font-bold text-foreground-muted">Week {w.week}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {w.dates.map((d) => {
                        const on = chosen.includes(d);
                        const g = givenOn(d);
                        const off = offOn(d);
                        return (
                          <button
                            key={d}
                            type="button"
                            aria-pressed={on}
                            disabled={!!off || g?.mine}
                            title={off ? off : g ? (g.mine ? `${teacherName} has it already` : `Given to ${g.teacherName} for that day`) : undefined}
                            onClick={() => setPicked(on ? chosen.filter((x) => x !== d) : [...chosen, d])}
                            className={cn(
                              "h-8 rounded-lg border px-2.5 text-xs font-bold transition-colors",
                              off || g?.mine
                                ? "cursor-not-allowed border-border bg-surface-muted text-foreground-muted"
                                : on
                                  ? "cursor-pointer border-primary bg-primary text-white"
                                  : cn("cursor-pointer bg-surface hover:border-primary/40 hover:text-foreground", g ? "border-warning/50 text-warning" : "border-border text-foreground-muted")
                            )}
                          >
                            {dateChip(d)}
                            {off && <span className="font-semibold"> · Holiday</span>}
                            {!off && g && <span className="font-semibold"> · {g.mine ? "already" : g.teacherName}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {o.value === "day" && scope === "day" && losing.length > 0 && (
              <p className="mt-1.5 ml-6.5 text-xs font-medium text-warning">
                {losing.map(({ d, g }) => `${dayAndMonth(d)} is ${g!.teacherName}'s now; ${teacherName} takes it instead.`).join(" ")}
              </p>
            )}
          </div>
        ))}
      </div>
      {ownWeeks.length > 0 && (
        <div aria-label="Weeks with their own timetable" className="space-y-1 rounded-xl bg-surface-muted/60 px-3 py-2 text-sm">
          {ownWeeks.map((w) => (
            <p key={w.week} className="text-foreground">
              <strong>Week {w.week}</strong> has its own timetable: {periodText} there is {w.now ?? "empty"}.
              {w.busy && <span className="block text-danger">In Week {w.week}, {w.busy}.</span>}
            </p>
          ))}
          {busyWeeks.length > 0 && (
            <label className="flex cursor-pointer items-center gap-2.5 pt-1 font-semibold text-foreground">
              <input type="checkbox" className="size-4 accent-primary" checked={freeing} onChange={(e) => setFreeing(e.target.checked)} />
              Take {teacherName} out of that class in {busyWeeks.map((w) => `Week ${w.week}`).join(", ")} (that period is left empty there)
            </label>
          )}
        </div>
      )}
      <ModalError message={error} />
      {takeBack && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="danger" size="sm" isDisabled={busy} onPress={takeBack.onKeep}>
            Keep {teacherName} here
          </Button>
          <span className="text-xs text-foreground-muted">{takeBack.text}</span>
        </div>
      )}
    </AppModal>
  );
}
