import { useState } from "react";
import { Clock3 } from "lucide-react";
import { Button } from "@heroui/react";
import type { ExamTimes } from "../../types";
import { endClock, minutesOf, weekdayDay } from "../../utils/exams";
import { metBy, timeRange, whenText, type Sitting } from "../../utils/sittings";
import { AppModal, CancelButton } from "../ui/AppModal";
import { ChipPicker } from "../ui/ChipPicker";
import { Field } from "../ui/Field";
import { TimeBox } from "../ui/TimeBox";

/**
 * The time of an oral or a practical (2027-01-01, the owner: "pucho, usi time mein ya alag se koi time"): the exam's time, or its own. What else the class has that day is said, and a
 * time that meets it is not taken. Its own time is offered right after the last of them. Kept with the row's Save.
 */
export function PartTimeDialog({ sitting, name, exam, own, all, onSet, onClose }: { sitting: Sitting; name: string; /** The hours of the paper. */ exam: ExamTimes; own: ExamTimes | null; all: readonly Sitting[]; onSet: (own: ExamTimes | null) => void; onClose: () => void }) {
  const others = all.filter((s) => s.date === sitting.date && !(s.owner === sitting.owner && s.part === sitting.part)).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const after = others.map((s) => s.endTime).sort().at(-1);
  const [mode, setMode] = useState(own ? "own" : "exam");
  const [times, setTimes] = useState<ExamTimes>(own ?? (after && minutesOf(after) <= 1379 ? { startTime: after, endTime: endClock(after, 60) } : exam));
  const [tried, setTried] = useState(false);
  const minutes = minutesOf(times.endTime) - minutesOf(times.startTime);
  // At the exam's time on the paper's own day it is held together with the written.
  const withPaper = mode === "exam" && all.some((s) => s.owner === sitting.owner && s.part < 0 && s.date === sitting.date);
  const met = withPaper ? undefined : metBy({ ...sitting, ...(mode === "own" ? times : exam) }, all);
  const problem = mode === "own" && Number.isNaN(minutes) ? "Set both times" : mode === "own" && minutes <= 0 ? "It must end after it starts" : mode === "own" && (minutes < 5 || minutes > 600) ? "The time is 5 minutes to 10 hours" : met ? `${whenText(met)} Choose another time.` : undefined;

  const submit = () => {
    setTried(true);
    if (problem) return;
    onSet(mode === "own" ? times : null);
    onClose();
  };

  return (
    <AppModal
      title={`${name} time · ${weekdayDay(sitting.date)}`}
      icon={Clock3}
      size="lg"
      wide
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} />
          <Button variant="primary" onPress={submit}>
            Done
          </Button>
        </>
      }
    >
      <ChipPicker
        label="Time"
        value={mode}
        options={[
          { value: "exam", label: `Exam time (${timeRange(exam)})` },
          { value: "own", label: "Another time" },
        ]}
        onChange={setMode}
      />
      {mode === "own" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="part-time-from" label="Starts" quiet>
            <TimeBox id="part-time-from" label="Starts" value={times.startTime} onChange={(startTime) => setTimes((t) => ({ ...t, startTime }))} />
          </Field>
          <Field id="part-time-to" label="Ends" quiet>
            <TimeBox id="part-time-to" label="Ends" value={times.endTime} onChange={(endTime) => setTimes((t) => ({ ...t, endTime }))} />
          </Field>
        </div>
      )}
      {others.length > 0 && <p className="text-sm text-foreground-muted">{`That day: ${others.map((s) => `${s.label} ${timeRange(s)}`).join(", ")}`}</p>}
      {(met || tried) && problem && (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      )}
    </AppModal>
  );
}
