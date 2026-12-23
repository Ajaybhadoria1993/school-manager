import { Lock } from "lucide-react";
import type { CustomFieldDef } from "../../constants/studentFields";
import { STAFF_DETAILS } from "../../constants/staffFields";
import { cn } from "../../utils/helpers";
import { setStaffAsked, setStaffRequired, staffModeOf, type StaffFieldsDraft } from "../../utils/staffFields";
import { FormFieldsCard, type FormFieldSection } from "../people/FormFieldsCard";
import { Toggle } from "../students/export/Toggle";

const usual = (group: (typeof STAFF_DETAILS)[number]["group"]) => STAFF_DETAILS.filter((d) => d.group === group).map((d) => ({ key: d.key, label: d.label }));

/** The person and the role Add staff always asks, and the usual details the school decides about, by section. */
const SECTIONS: FormFieldSection[] = [
  { title: "Personal", rows: [{ key: "name", label: "Name", always: true }, ...usual("Personal")] },
  { title: "Address", rows: usual("Address") },
  { title: "Job", rows: [{ key: "role", label: "Role", always: true }, ...usual("Job")] },
];
const ALWAYS = new Set(SECTIONS.flatMap((s) => s.rows).filter((r) => r.always).map((r) => r.key));

/** Staff > Manage fields > Add staff form (`FormFieldsCard`). */
export function StaffFormCard({
  draft,
  onChange,
  onAdd,
  onEdit,
  open,
  onOpenChange,
}: {
  draft: StaffFieldsDraft;
  onChange: (draft: StaffFieldsDraft) => void;
  onAdd: () => void;
  onEdit: (field: CustomFieldDef) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mandatory = (key: string) => {
    if (ALWAYS.has(key)) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-foreground-muted" title="Always asked on Add staff">
          <Lock className="size-3" aria-hidden />
          Always
        </span>
      );
    }
    const own = draft.custom.find((f) => f.key === key);
    if (own?.type === "yesNo") return <span className="text-xs font-semibold text-foreground-muted/80">Optional</span>;
    const mode = staffModeOf(draft, key);
    if (mode === "hidden") return <span className="text-xs text-foreground-muted/60">—</span>;
    const required = mode === "required";
    const label = own?.label ?? STAFF_DETAILS.find((d) => d.key === key)?.label ?? key;
    return (
      <span className="flex items-center gap-1.5">
        <Toggle checked={required} onChange={(next) => onChange(setStaffRequired(draft, key, next))} label={`${label} mandatory`} />
        <span className={cn("text-xs font-bold transition-colors", required ? "text-primary-deep" : "text-foreground-muted")}>{required ? "Mandatory" : "Optional"}</span>
      </span>
    );
  };
  return (
    <FormFieldsCard
      title="Add staff form"
      note="The boxes Add staff shows."
      formName="Add staff"
      id="staff-form-fields"
      sections={SECTIONS}
      own={draft.custom}
      isAsked={(key) => ALWAYS.has(key) || staffModeOf(draft, key) !== "hidden"}
      isRequired={(key) => !ALWAYS.has(key) && staffModeOf(draft, key) === "required"}
      onAsked={(key, next) => onChange(setStaffAsked(draft, key, next))}
      mandatory={mandatory}
      onAdd={onAdd}
      onEdit={onEdit}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}
