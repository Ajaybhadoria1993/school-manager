import { useState } from "react";
import { Button } from "@heroui/react";
import { UserPlus } from "lucide-react";
import { useAddStudentGuardianMutation } from "../../../redux/api/studentsApi";
import { PARENT_RELATIONS, RELATIONS } from "../../../constants/students";
import { normaliseMobile } from "../../../utils/studentImport";
import type { Relation, StudentDetail } from "../../../types";
import { useSave } from "../../classes/useSave";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";

/**
 * "Add parent": for a student who came without one (a bulk upload needs only a name and a class). A name and a relation are needed; the
 * mobile number is what the parent signs in to the parent app with, and a parent the school already has by that number is linked, not
 * copied. A child has one father and one mother, so a relation already taken is not offered.
 */
export function AddParentDialog({ student, onClose }: { student: StudentDetail; onClose: () => void }) {
  const [add] = useAddStudentGuardianMutation();
  const { busy, error, run } = useSave(onClose);
  const taken = new Set(student.guardians.map((g) => g.relation));
  const offered = RELATIONS.filter((r) => !(PARENT_RELATIONS.includes(r) && taken.has(r)));
  const [relation, setRelation] = useState<Relation>(offered[0] ?? "Guardian");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [problem, setProblem] = useState<{ field: "name" | "mobile"; message: string } | null>(null);

  function save() {
    const digits = normaliseMobile(mobile);
    if (name.trim().length < 2) return setProblem({ field: "name", message: "Enter the parent's name" });
    if (mobile.trim() && !/^[6-9]\d{9}$/.test(digits)) return setProblem({ field: "mobile", message: "Enter a 10-digit mobile number starting with 6, 7, 8 or 9" });
    setProblem(null);
    void run(() => add({ id: student.id, name: name.trim(), relation, ...(mobile.trim() ? { mobile: digits } : {}) }).unwrap());
  }

  return (
    <AppModal
      title={`Add a parent of ${student.name}`}
      icon={UserPlus}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" isPending={busy} onPress={save}>
            Add parent
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="parent-relation" label="Relation">
          <Select id="parent-relation" aria-label="Relation" value={relation} options={offered.map((r) => ({ value: r, label: r }))} onChange={(v) => setRelation(v as Relation)} />
        </Field>
        <Field id="parent-name" label="Name" error={problem?.field === "name" ? problem.message : undefined}>
          <Input id="parent-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </Field>
        <Field id="parent-mobile" label="Mobile number" optional error={problem?.field === "mobile" ? problem.message : undefined}>
          <Input id="parent-mobile" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} autoComplete="off" />
        </Field>
      </div>
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
