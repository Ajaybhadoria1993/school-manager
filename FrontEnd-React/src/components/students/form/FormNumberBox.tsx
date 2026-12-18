import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { fieldId, type StudentForm } from "../../../hooks/useStudentForm";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";
import { useCheckFormNumberMutation } from "../../../redux/api/studentsApi";
import type { FormNumberHolder } from "../../../types";
import { asks, mayLeave } from "../../../utils/fieldRules";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";

/** What the server says to a number someone already has, in its words (the admission says the same when it refuses). */
const formNumberTakenText = (number: string, holder: FormNumberHolder) =>
  `Form number ${number} is already ${holder.name}'s (${holder.admissionNumber})${holder.inactive ? ", who is inactive" : ""}. Use another number`;

/**
 * The form number of the office file. Once the number stops changing for a moment, ONE request asks the server whether another student
 * has it, and says so in amber under the box (the admission is refused on the server all the same; this only warns early).
 */
export function FormNumberBox({ form }: { form: StudentForm }) {
  const [check] = useCheckFormNumberMutation();
  const [answer, setAnswer] = useState<{ number: string; holder: FormNumberHolder | null } | null>(null);
  const typed = form.values.formNumber.trim();
  const settled = useDebouncedValue(typed, 500);

  useEffect(() => {
    if (!settled) return;
    let current = true;
    check({ number: settled, studentId: form.studentId })
      .unwrap()
      .then((r) => current && setAnswer({ number: settled, holder: r.data?.taken ?? null }))
      .catch(() => current && setAnswer(null));
    return () => {
      current = false;
    };
  }, [settled, form.studentId, check]);

  if (!asks(form.rules, "formNumber")) return null;
  // The answer is about one number: it is shown only while that number is what is in the box.
  const taken = answer && answer.number === typed ? answer.holder : null;
  return (
    <Field id={fieldId("formNumber")} label="Form number" optional={mayLeave(form.rules, "formNumber")} error={form.errorOf("formNumber")}>
      <Input {...form.bind("formNumber")} maxLength={20} placeholder="The number on the form in the office" autoComplete="off" />
      {taken && !form.errorOf("formNumber") && (
        <p role="status" className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-warning">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
          {formNumberTakenText(typed, taken)}
        </p>
      )}
    </Field>
  );
}
