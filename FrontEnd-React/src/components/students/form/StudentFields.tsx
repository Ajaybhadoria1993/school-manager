import { useContext } from "react";
import { CalendarDays, Cake, UserRound } from "lucide-react";
import { AdmissionPhotosContext, STUDENT_PHOTO_KEY } from "../../../hooks/useAdmissionPhotos";
import { FacePhotoPicker } from "../../documents/FacePhotoPicker";
import { GenderAvatar } from "../GenderAvatar";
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
  /** A list keeps only those (the page's Personal Information has the blood group; the religion and the house are in other parts of it). */
  extras?: boolean | readonly ("bloodGroup" | "religion" | "house")[];
}) {
  const extra = (key: "bloodGroup" | "religion" | "house") => (Array.isArray(extras) ? extras.includes(key) : !!extras);
  const { values } = form;
  const today = todayInIndia();
  const admittedOn = values.admissionDate || today;
  const age = /^\d{4}-\d{2}-\d{2}$/.test(values.dateOfBirth) ? ageOn(values.dateOfBirth, admittedOn) : null;
  const ageOk = age !== null && age >= MIN_AGE && age <= MAX_AGE;
  // Add student: the student's photo is chosen here and saved once they are admitted (on their page it has its own place).
  const photos = useContext(AdmissionPhotosContext);
  const newPhotos = mode === "admit" ? photos : null;
  const childName = `${values.firstName} ${values.lastName}`.trim();

  return (
    <FormSection
      index={index}
      icon={UserRound}
      title="Student"
      tip="The admission number (for example ADM-2026-0001) is not typed: the school's counter gives the next one when you press Admit, and it never changes."
    >
      {/* Add student: the photo at the left of the boxes, its top at the first row's boxes (under a phone's width, above them at the left). */}
      <div className={newPhotos ? "flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6" : undefined}>
      {newPhotos && (
        <div className="self-start sm:pt-6">
          <FacePhotoPicker
            size="lg"
            name={childName || "the student"}
            drawn={<GenderAvatar gender={values.gender || null} />}
            photo={newPhotos.previewOf(STUDENT_PHOTO_KEY)}
            onPick={(picture, fileName) => newPhotos.pick(STUDENT_PHOTO_KEY, picture, fileName)}
            onRemove={() => newPhotos.remove(STUDENT_PHOTO_KEY)}
          />
        </div>
      )}
      <div className={cn(FORM_GRID, newPhotos && "min-w-0 flex-1")}>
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
        {extra("bloodGroup") && <FieldBox form={form} rule="bloodGroup" />}
        {extra("religion") && <FieldBox form={form} rule="religion" />}
        {extra("house") && <FieldBox form={form} rule="house" />}
      </div>
      </div>
    </FormSection>
  );
}
