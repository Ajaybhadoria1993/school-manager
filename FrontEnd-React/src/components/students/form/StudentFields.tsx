import { CalendarDays, Cake, UserRound } from "lucide-react";
import { CATEGORIES, GENDERS, MAX_AGE, MIN_AGE } from "../../../constants/students";
import { asks, mayLeave } from "../../../utils/fieldRules";
import { fieldId, type StudentForm } from "../../../hooks/useStudentForm";
import { cn } from "../../../utils/helpers";
import { ageOn, todayInIndia } from "../../../utils/students";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";
import { AdmissionDateField } from "./AdmissionDateField";
import { ChoiceSelect } from "./ChoiceSelect";
import { FieldBox } from "./FieldBox";
import { FormSection } from "./FormSection";
import { FORM_GRID } from "./formGrid";

/**
 * The student, in rows of three like a new-patient form: first name, last name and gender; date of birth, admission date and the
 * age they come to (worked out, not typed); category, blood group, religion and house (each as the school wants it, or not asked).
 * `admissionDate={false}` leaves the admission date out (the admission page asks it in its Academic step); `extras={false}` leaves the
 * blood group, religion and house out (the admission page asks them where the school placed them).
 */
export function StudentFields({
  form,
  mode,
  index = 0,
  admissionDate = true,
  extras = true,
}: {
  form: StudentForm;
  mode: "admit" | "edit";
  index?: number;
  admissionDate?: boolean;
  extras?: boolean;
}) {
  const { values } = form;
  const today = todayInIndia();
  const admittedOn = values.admissionDate || today;
  const age = /^\d{4}-\d{2}-\d{2}$/.test(values.dateOfBirth) ? ageOn(values.dateOfBirth, admittedOn) : null;
  const ageOk = age !== null && age >= MIN_AGE && age <= MAX_AGE;

  return (
    <FormSection
      index={index}
      icon={UserRound}
      title="Student"
      tip="The admission number (for example ADM-2026-0001) is not typed: the school's counter gives the next one when you press Admit, and it never changes."
    >
      <div className={FORM_GRID}>
        <Field id={fieldId("firstName")} label="First name" error={form.errorOf("firstName")}>
          <Input {...form.bind("firstName")} maxLength={50} autoComplete="off" placeholder="For example Asha" />
        </Field>
        {asks(form.rules, "lastName") && (
          <Field id={fieldId("lastName")} label="Last name" optional={mayLeave(form.rules, "lastName")} error={form.errorOf("lastName")}>
            <Input {...form.bind("lastName")} maxLength={50} autoComplete="off" placeholder="For example Verma" />
          </Field>
        )}
        {asks(form.rules, "gender") && (
          <Field id={fieldId("gender")} label="Gender" optional={mayLeave(form.rules, "gender")} error={form.errorOf("gender")}>
            <Select
              id={fieldId("gender")}
              value={values.gender}
              options={GENDERS}
              placeholder="Select gender"
              invalid={!!form.errorOf("gender")}
              onChange={(g) => {
                form.set("gender", g);
                form.touch("gender");
              }}
            />
          </Field>
        )}

        {asks(form.rules, "dateOfBirth") && (
          <Field id={fieldId("dateOfBirth")} label="Date of birth" optional={mayLeave(form.rules, "dateOfBirth")} error={form.errorOf("dateOfBirth")} hint={`${MIN_AGE} to ${MAX_AGE} years old.`}>
            <Input {...form.bind("dateOfBirth")} type="date" icon={CalendarDays} max={today} min="1990-01-01" />
          </Field>
        )}
        {/* On the admission page's steps the admission date is in the Academic step, so it is left out here. */}
        {admissionDate && <AdmissionDateField form={form} mode={mode} />}
        {asks(form.rules, "dateOfBirth") && (
        <div>
          <p className="mb-1.5 block text-sm font-semibold text-foreground">Age</p>
          <p
            aria-live="polite"
            className={cn(
              "flex h-12 items-center gap-2 rounded-[10px] border border-dashed px-3.5 text-sm",
              age === null ? "border-border text-foreground-muted" : ageOk ? "border-success-line bg-success-soft/50 font-semibold text-success" : "border-danger-line bg-danger-soft/50 font-semibold text-danger"
            )}
          >
            <Cake className="size-4 shrink-0" aria-hidden />
            {age === null ? "From the date of birth" : `${age} year${age === 1 ? "" : "s"}`}
          </p>
          <p className="mt-1.5 text-xs text-foreground-muted">On the admission date.</p>
        </div>
        )}

        {asks(form.rules, "category") && (
          <Field id={fieldId("category")} label="Category" optional={mayLeave(form.rules, "category")} error={form.errorOf("category")}>
            <ChoiceSelect form={form} path="category" options={CATEGORIES} placeholder="Select category" required={!mayLeave(form.rules, "category")} />
          </Field>
        )}
        {extras && <FieldBox form={form} rule="bloodGroup" />}
        {extras && <FieldBox form={form} rule="religion" />}
        {extras && <FieldBox form={form} rule="house" />}
      </div>
    </FormSection>
  );
}
