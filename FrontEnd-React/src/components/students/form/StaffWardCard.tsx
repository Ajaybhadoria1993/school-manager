import { UsersRound } from "lucide-react";
import { fieldId, type StudentForm } from "../../../hooks/useStudentForm";
import { useGetStaffChoicesQuery } from "../../../redux/api/studentsApi";
import { ChipPicker } from "../../ui/ChipPicker";
import { Field } from "../../ui/Field";
import { Select } from "../../ui/Select";
import { Switch } from "../../ui/Switch";
import { FormSection } from "./FormSection";
import { FORM_GRID } from "./formGrid";

const RELATIONS = [
  { value: "child", label: "Child" },
  { value: "relative", label: "Relative" },
] as const;

/**
 * Optional (2026-12-07, owner: "staff ya teacher ka bachcha ya relative hai to naam batao; fir fees mein dikhega"): the student is a child
 * or relative of one of the school's teachers or staff. The list is asked for only when it is switched on.
 */
export function StaffWardCard({ form, index }: { form: StudentForm; index: number }) {
  const ward = form.values.staffWard;
  const { data, isFetching } = useGetStaffChoicesQuery(undefined, { skip: !ward.on });
  const people = data?.data.items ?? [];
  const options = people.map((p) => ({ value: `${p.kind}:${p.personId}`, label: `${p.name} (${p.post})` }));
  // Someone no longer working here stays shown as saved.
  const saved = ward.person && !options.some((o) => o.value === ward.person) && !isFetching ? [{ value: ward.person, label: "Chosen earlier" }] : [];
  const path = "staffWard.person";
  // The server names the id it could not find.
  const error = form.errorOf(path) ?? form.errorOf("staffWard.personId");

  return (
    <FormSection index={index} icon={UsersRound} title="School staff family">
      <div className="space-y-4">
        <Switch checked={ward.on} onChange={(on) => form.set("staffWard.on", on)}>
          Child or relative of our teacher or staff
        </Switch>
        {ward.on && (
          <div className={FORM_GRID}>
            <Field id={fieldId(path)} label="Teacher or staff member" error={error}>
              <Select
                id={fieldId(path)}
                value={ward.person}
                options={[...saved, ...options]}
                placeholder={isFetching ? "Loading…" : "Choose the person"}
                invalid={!!error}
                onChange={(person) => form.set(path, person)}
              />
            </Field>
            <ChipPicker label="Relation" options={RELATIONS} value={ward.relation} onChange={(relation) => form.set("staffWard.relation", relation)} />
          </div>
        )}
      </div>
    </FormSection>
  );
}
