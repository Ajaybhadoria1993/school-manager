import { useState } from "react";
import { Clock3 } from "lucide-react";
import { Button } from "@heroui/react";
import { useSetExamTimingMutation } from "../../redux/api/examsApi";
import type { ExamClassRef, ExamDetail, ExamTimes } from "../../types";
import { classesOfExam, classTiming, clock12, minutesOf, ownTiming } from "../../utils/exams";
import { useSave } from "../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { ChipPicker } from "../ui/ChipPicker";
import { Field } from "../ui/Field";
import { TimeBox } from "../ui/TimeBox";
import { useToast } from "../ui/toast-context";

type For = "all" | "class";

const problemOf = ({ startTime, endTime }: ExamTimes): string | undefined => {
  const minutes = minutesOf(endTime) - minutesOf(startTime);
  if (Number.isNaN(minutes)) return "Set both times";
  if (minutes <= 0) return "The exam must end after it starts";
  return minutes < 5 || minutes > 600 ? "The time is 5 minutes to 10 hours" : undefined;
};

/**
 * The time of an exam (2027-01-01, the owner: "default sab mein ek hi timing, aur chaho to kisi ek class ki alag"): one for all its classes, or this class's own.
 * For all classes, one that has its own keeps it (said here), but the class this was opened on goes back to the common time. The papers still to come move with it.
 */
export function ExamTimeDialog({ exam, klass, onClose }: { exam: ExamDetail; klass: ExamClassRef; onClose: () => void }) {
  const toast = useToast();
  const [save] = useSetExamTimingMutation();
  const classes = classesOfExam(exam);
  const own = ownTiming(exam, klass.id);
  const [whose, setWhose] = useState<For>(own && classes.length > 1 ? "class" : "all");
  // Each choice keeps its own times, so that a class going back to the common time sees that time.
  const [times, setTimes] = useState<Record<For, ExamTimes>>({ all: classTiming(exam, own ? null : klass.id), class: classTiming(exam, klass.id) });
  const [tried, setTried] = useState(false);
  const { busy, error, run, clearError } = useSave(onClose);
  const now = times[whose];
  const problem = problemOf(now);
  const set = (next: Partial<ExamTimes>) => {
    clearError();
    setTimes((was) => ({ ...was, [whose]: { ...was[whose], ...next } }));
  };
  const apart = classes.filter((c) => c.id !== klass.id && ownTiming(exam, c.id));

  const submit = () => {
    setTried(true);
    if (problem) return;
    void run(async () => {
      await save({ examId: exam.id, for: whose, classId: klass.id, ...now }).unwrap();
      toast.push("success", `${whose === "class" ? klass.name : exam.name}: ${clock12(now.startTime)} to ${clock12(now.endTime)}`);
    });
  };

  return (
    <AppModal
      title="Exam time"
      icon={Clock3}
      size="lg"
      wide
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" isPending={busy} onPress={submit}>
            {classes.length === 1 ? "Save" : whose === "all" ? "Save for all classes" : `Save for ${klass.name}`}
          </Button>
        </>
      }
    >
      {classes.length > 1 && (
        <Field id="exam-time-for" label="For" quiet>
          <ChipPicker
            label="For"
            value={whose}
            options={[
              { value: "all", label: "All classes" },
              { value: "class", label: `Only ${klass.name}` },
            ]}
            onChange={(v) => {
              clearError();
              setWhose(v as For);
            }}
          />
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="exam-time-from" label="Starts" quiet>
          <TimeBox id="exam-time-from" label="Starts" value={now.startTime} onChange={(startTime) => set({ startTime })} />
        </Field>
        <Field id="exam-time-to" label="Ends" quiet>
          <TimeBox id="exam-time-to" label="Ends" value={now.endTime} onChange={(endTime) => set({ endTime })} />
        </Field>
      </div>
      {tried && problem && (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      )}
      {whose === "all" && apart.length > 0 && (
        <p className="text-sm text-foreground-muted">
          {`Own time stays: ${apart.map((c) => `${c.name} (${clock12(ownTiming(exam, c.id)!.startTime)} to ${clock12(ownTiming(exam, c.id)!.endTime)})`).join(", ")}`}
        </p>
      )}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
