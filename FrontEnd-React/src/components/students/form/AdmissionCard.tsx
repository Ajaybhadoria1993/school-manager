import { CalendarPlus } from "lucide-react";
import type { StudentForm } from "../../../hooks/useStudentForm";
import { asks } from "../../../utils/fieldRules";
import { ChipPicker } from "../../ui/ChipPicker";
import { Field } from "../../ui/Field";
import { AdmissionDateField } from "./AdmissionDateField";
import { FormSection } from "./FormSection";
import { FORM_GRID } from "./formGrid";

const STUDENT_TYPE_CHIPS = [
  { value: "new", label: "New student" },
  { value: "old", label: "Old student" },
];

/**
 * The admission, in the Academic step of the admission page: whether the student is new (chosen to start with) or old, one the school already
 * had (the fees differ), and the admission date when the school asks for it (when it does not, it is today). The admission number is not
 * typed: the school's counter gives the next one when Admit is pressed.
 */
export function AdmissionCard({ form, index = 0 }: { form: StudentForm; index?: number }) {
  return (
    <FormSection
      index={index}
      icon={CalendarPlus}
      title="Admission"
      tip="The admission number (for example ADM-2026-0001) is not typed: the school's counter gives the next one when you press Admit, and it never changes."
    >
      <div className="space-y-4">
        <Field id="student-type" label="New or old student" quiet>
          <ChipPicker label="New or old student" value={form.values.studentType} options={STUDENT_TYPE_CHIPS} onChange={(type) => form.set("studentType", type)} />
        </Field>
        {asks(form.rules, "admissionDate") && (
          <div className={FORM_GRID}>
            <AdmissionDateField form={form} mode="admit" />
          </div>
        )}
      </div>
    </FormSection>
  );
}
