import { useState } from "react";
import { useSaveClassRemarkMutation } from "../../redux/api/examsApi";
import { getApiError } from "../../utils/apiErrors";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Textarea } from "../ui/Input";
import { useToast } from "../ui/toast-context";
import { LeaveGuard } from "../ui/LeaveGuard";

/**
 * The class teacher's remark on one child's report card, written in her own Preview (2026-12-17, the owner: "class teacher apne login se remark likh sake"). It is the
 * line the school's Documents page writes too: saved on its own with the child, printed on the card, taken away when written empty. Not part of the printed page.
 */
export function ClassRemarkBox({ place, studentId, saved }: { place: { examId: string; classId: string; sectionId: string | null }; studentId: string; saved: string | null }) {
  const [text, setText] = useState(saved ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [save, saving] = useSaveClassRemarkMutation();
  const { push } = useToast();
  const changed = text.trim() !== (saved ?? "");

  async function submit() {
    setProblem(null);
    try {
      await save({ ...place, studentId, remark: text.trim() }).unwrap();
      push("success", text.trim() === "" ? "Remark taken away" : "Remark saved");
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not save the remark. Please try again.");
    }
  }

  return (
    <div className="print:hidden mx-auto mt-3 max-w-2xl space-y-2 px-5 pb-4">
      <LeaveGuard when={changed} params={["exam", "tab"]} />
      <Field id={`remark-${studentId}`} label="Class teacher's remark" error={problem ?? undefined}>
        <Textarea id={`remark-${studentId}`} value={text} maxLength={300} rows={2} onChange={(e) => setText(e.target.value)} />
      </Field>
      <Button variant="outline" size="sm" onClick={() => void submit()} loading={saving.isLoading} disabled={!changed}>
        Save remark
      </Button>
    </div>
  );
}
