import type { CustomFieldDef } from "../../../constants/studentFields";
import { TEACHER_DETAILS } from "../../../constants/teacherFields";
import { detailOfColumn, isAskedDetail, isRequiredDetail, setTeacherAsked, setTeacherMandatory, type TeacherFieldsDraft } from "../../../utils/teacherLayout";
import { FormFieldsCard, type FormFieldSection } from "../../people/FormFieldsCard";
import { TeacherMandatoryCell } from "./TeacherMandatoryCell";

const usual = (group: (typeof TEACHER_DETAILS)[number]["group"]) => TEACHER_DETAILS.filter((d) => d.group === group).map((d) => ({ key: d.key, label: d.label }));

/** The name Add teacher always asks, and the usual details the school decides about, by section. */
const SECTIONS: FormFieldSection[] = [
  {
    title: "Personal",
    rows: [{ key: "name", label: "Name", always: true }, ...usual("Personal")],
  },
  { title: "Address", rows: usual("Address") },
  { title: "Job", rows: usual("Job") },
  { title: "Teaching", rows: usual("Teaching") },
];

/**
 * Teacher > Manage fields > Add teacher form (`FormFieldsCard`). Mandatory is the same setting as in the Excel's list, so a mandatory
 * detail is a column of the file too; only the name is always asked.
 */
export function TeacherFormCard({
  draft,
  onChange,
  onAdd,
  onEdit,
  open,
  onOpenChange,
}: {
  draft: TeacherFieldsDraft;
  onChange: (draft: TeacherFieldsDraft) => void;
  onAdd: () => void;
  onEdit: (field: CustomFieldDef) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <FormFieldsCard
      title="Add teacher form"
      note="The boxes Add teacher shows. A mandatory detail is a column of the Excel too."
      formName="Add teacher"
      id="teacher-form-fields"
      sections={SECTIONS}
      own={draft.custom}
      isAsked={(key) => {
        const detail = detailOfColumn(key, draft.custom);
        return detail ? isAskedDetail(draft, detail) : true;
      }}
      isRequired={(key) => {
        const detail = detailOfColumn(key, draft.custom);
        return !!detail && isRequiredDetail(draft, detail);
      }}
      onAsked={(key, next) => {
        const detail = detailOfColumn(key, draft.custom);
        if (detail) onChange(setTeacherAsked(draft, detail, next));
      }}
      mandatory={(key) => <TeacherMandatoryCell draft={draft} rowKey={key} onRequired={(required) => onChange(setTeacherMandatory(draft, key, required))} />}
      onAdd={onAdd}
      onEdit={onEdit}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}
