import { useState } from "react";
import { UserRoundCog } from "lucide-react";
import { Button } from "@heroui/react";
import { dayAndMonth } from "../../utils/teacherChange";
import { AppModal, ModalError } from "../ui/AppModal";

export type TeacherScope = "always" | "period" | "week" | "all" | "day";

/** A week with a timetable of its own, as it is in this period (2026-12-25): what it has there, and whether the new teacher has another class then. */
export interface OwnWeekNote {
  week: number;
  /** "English · Esha Saxena", or null for nothing. */
  now: string | null;
  /** "Bharat Jain is teaching Class 2 (Science) then", or null. */
  busy: string | null;
}

/**
 * A saved lesson was given to another teacher (2026-12-10, the owner: "to puche ... ek din k liye ya har week, aur ess subject ka main teacher kon
 * h"): for how long they teach it. Nothing in the week changes until the school answers; Cancel leaves the lesson as it was.
 */
export function TeacherChangeDialog({
  teacherName,
  subjectName,
  mainName,
  periodText,
  everyWeekText,
  onlyWeekText,
  ownWeeks = [],
  takeBack = null,
  date,
  busy,
  error,
  onChoose,
  onClose,
}: {
  teacherName: string;
  subjectName: string;
  /** The subject's main teacher in this class, or none yet. */
  mainName: string | null;
  /** "Monday, Period 8". */
  periodText: string;
  /** How far "only this period" reaches: "every week", "in Week 1, 2 and 4", or "in Week 2". */
  everyWeekText: string;
  /**
   * "in Week 1" when other weeks follow Week 1 (2026-12-25, the owner: "sirf yahi change rakhna hai is week ka, ya chaaron week"): the period changes in
   * Week 1 only, and the weeks that follow it keep the teacher they had. Null: no such choice (another week, or no week follows Week 1).
   */
  onlyWeekText: string | null;
  /**
   * The weeks with a timetable of their own (2026-12-25, the owner: "Week 3 ka pata nahi hai, wo bhi batao; Week 3 me jo bhi ho hat jaye aur yahi
   * rahe"): what they have in this period, and the choice to put this lesson there too ("every week, Week 3 too").
   */
  ownWeeks?: OwnWeekNote[];
  /**
   * "Only that day" was refused because another class has this teacher that day through a one-day change (2026-12-25, the owner: "button do"):
   * the way to keep them here, by taking that change back (that class's period goes back to its own teacher that day).
   */
  takeBack?: { text: string; onKeep: () => void } | null;
  /** The date of "only that day", or null when it cannot be asked (a timetable that is not published). */
  date: string | null;
  busy: boolean;
  error: string | null;
  /** `freeWeeks`: the weeks where the teacher is to be taken out of the other class that has them then. */
  onChoose: (scope: TeacherScope, topics: boolean, freeWeeks: number[]) => void;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<TeacherScope | null>(null);
  const [topics, setTopics] = useState(false);
  const [freeing, setFreeing] = useState(true);
  const weeksText = ownWeeks.map((w) => `Week ${w.week}`).join(", ").replace(/, ([^,]*)$/, " and $1");
  // The weeks of their own this answer reaches, where the teacher has another class then.
  const reaches = scope === "all" || scope === "always";
  const busyWeeks = reaches ? ownWeeks.filter((w) => w.busy) : [];
  const options: { value: TeacherScope; label: string }[] = [
    { value: "always", label: `From now on, every ${subjectName} period` },
    { value: "period", label: `Only ${periodText}, ${everyWeekText}` },
    ...(ownWeeks.length > 0 ? [{ value: "all" as const, label: `Only ${periodText}, every week (${weeksText} too)` }] : []),
    ...(onlyWeekText ? [{ value: "week" as const, label: `Only ${periodText}, ${onlyWeekText}` }] : []),
    ...(date ? [{ value: "day" as const, label: `Only on ${dayAndMonth(date)}` }] : []),
  ];

  return (
    <AppModal
      title={`How long will ${teacherName} teach?`}
      icon={UserRoundCog}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onPress={() => scope && onChoose(scope, topics, freeing ? busyWeeks.map((w) => w.week) : [])} isDisabled={!scope || busy}>
            OK
          </Button>
        </>
      }
    >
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
            {(o.value === "period" || o.value === "week" || o.value === "all") && scope === o.value && (
              <label className="mt-2 ml-6.5 flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
                <input type="checkbox" className="size-4 accent-primary" checked={topics} onChange={(e) => setTopics(e.target.checked)} />
                {teacherName} can also write the exam topics
              </label>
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
