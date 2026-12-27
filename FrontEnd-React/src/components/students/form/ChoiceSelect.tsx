import { fieldId, type StudentForm } from "../../../hooks/useStudentForm";
import { getAt } from "../../../utils/students";
import { Select } from "../../ui/Select";

/** The dropdowns' row for "nothing chosen": the form keeps an empty text for it. */
const NONE = "none";

/**
 * A dropdown for one detail of the form at `path` (category, blood group, religion, disability...). An optional detail gets a first
 * row that clears it ("Not given"), so it can be emptied again; a mandatory one (`required`) has none. The app's one Select underneath.
 */
export function ChoiceSelect({
  form,
  path,
  options,
  placeholder,
  required = false,
  emptyLabel = "Not given",
}: {
  form: StudentForm;
  path: string;
  options: readonly string[];
  placeholder: string;
  required?: boolean;
  emptyLabel?: string;
}) {
  const value = String(getAt(form.values, path) ?? "");
  return (
    <Select
      id={fieldId(path)}
      value={value || ""}
      // A value saved before that is not one of the choices (typed in an older form or an Excel) is still shown, and kept until changed.
      options={[...(required ? [] : [{ value: NONE, label: emptyLabel }]), ...(value && !options.includes(value) ? [{ value, label: value }] : []), ...options.map((o) => ({ value: o, label: o }))]}
      placeholder={placeholder}
      invalid={!!form.errorOf(path)}
      onChange={(next) => {
        form.set(path, next === NONE ? "" : next);
        form.touch(path);
      }}
    />
  );
}
