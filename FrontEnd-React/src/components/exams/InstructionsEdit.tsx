import { useState } from "react";
import { useUpdateExamMutation } from "../../redux/api/examsApi";
import type { ExamDetail } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { reportChoices } from "../../utils/exams";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";
import { LeaveGuard } from "../ui/LeaveGuard";

const NOT_SET = "none";
const MAX_NOTE = 300;

/**
 * The instructions of an exam changed where they are read, under the time table (2026-12-09, the user: "instruction ke right side edit icon, wahi ke
 * wahi change kar paye, save dabane par"): how long before to come and the school's note, with their own Save and Cancel. Only these two are sent.
 */
export function InstructionsEdit({ exam, onClose }: { exam: ExamDetail; onClose: () => void }) {
  const toast = useToast();
  const [update, { isLoading }] = useUpdateExamMutation();
  const [reportBefore, setReportBefore] = useState(exam.reportBefore ? String(exam.reportBefore) : NOT_SET);
  const [note, setNote] = useState(exam.note ?? "");
  const [failed, setFailed] = useState<string | null>(null);

  async function save() {
    setFailed(null);
    try {
      await update({ id: exam.id, note: note.trim() || null, reportBefore: reportBefore === NOT_SET ? null : Number(reportBefore) }).unwrap();
      toast.push("success", "The instructions are saved.");
      onClose();
    } catch (err) {
      setFailed(getApiError(err)?.message ?? "Could not save the instructions. Please try again.");
    }
  }

  return (
    <div className="mt-2 space-y-2">
      <LeaveGuard when={note !== (exam.note ?? "") || reportBefore !== (exam.reportBefore ? String(exam.reportBefore) : NOT_SET)} params={["exam", "tab", "class"]} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-56">
          <Select id="instructions-report" aria-label="Come before the exam" value={reportBefore} onChange={setReportBefore} options={[{ value: NOT_SET, label: "Not set" }, ...reportChoices(exam.reportBefore)]} />
        </div>
        <div className="min-w-60 flex-1">
          <Input aria-label="Note" value={note} maxLength={MAX_NOTE} placeholder="Bring your own geometry box..." onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
      {failed && (
        <p role="alert" className="text-xs font-medium text-danger">
          {failed}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={isLoading}>
          Cancel
        </Button>
        <Button size="sm" onClick={() => void save()} disabled={isLoading} aria-label="Save instructions">
          Save
        </Button>
      </div>
    </div>
  );
}
