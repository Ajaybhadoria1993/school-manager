import { useState } from "react";
import { UserRoundCog } from "lucide-react";
import { Button } from "@heroui/react";
import { dayAndMonth } from "../../utils/teacherChange";
import { AppModal, ModalError } from "../ui/AppModal";

export type TeacherScope = "always" | "period" | "day";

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
  /** How far "only this period" reaches: "every week", or "in Week 2". */
  everyWeekText: string;
  /** The date of "only that day", or null when it cannot be asked (a timetable that is not published). */
  date: string | null;
  busy: boolean;
  error: string | null;
  onChoose: (scope: TeacherScope, topics: boolean) => void;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<TeacherScope | null>(null);
  const [topics, setTopics] = useState(false);
  const options: { value: TeacherScope; label: string }[] = [
    { value: "always", label: `From now on, every ${subjectName} period` },
    { value: "period", label: `Only ${periodText}, ${everyWeekText}` },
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
          <Button variant="primary" onPress={() => scope && onChoose(scope, topics)} isDisabled={!scope || busy}>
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
            {o.value === "period" && scope === "period" && (
              <label className="mt-2 ml-6.5 flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
                <input type="checkbox" className="size-4 accent-primary" checked={topics} onChange={(e) => setTopics(e.target.checked)} />
                {teacherName} can also write the exam topics
              </label>
            )}
          </div>
        ))}
      </div>
      <ModalError message={error} />
    </AppModal>
  );
}
