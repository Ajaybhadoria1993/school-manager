import { useState } from "react";
import { UserCheck } from "lucide-react";
import { Button } from "@heroui/react";
import { useGetStructureQuery } from "../../../redux/api/academicsApi";
import { useReactivateStudentsMutation } from "../../../redux/api/studentsApi";
import { namesPreview } from "../../../utils/students";
import { useSave } from "../../classes/useSave";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Field } from "../../ui/Field";
import { Select } from "../../ui/Select";
import { useToast } from "../../ui/toast-context";
import type { ReactivatePlacement, RelationNeed, RollNumberNeed } from "../../../types";
import { RelationDialog } from "./RelationDialog";
import { RollNumberDialog } from "./RollNumberDialog";
import { relationNeeds, rollNumberNeeds } from "./relationNeeds";

/**
 * "Where does this student study this year?": a student who left in an earlier year has no class in the running year, so making them
 * active needs one. The class and section are the running year's; their old classes stay in their history as they were. One request
 * for every student chosen (a student who already has a class this year keeps it). A full section is refused by the server and said here.
 */
export function PlacementDialog({ students, onClose, onDone }: { students: { id: string; name: string }[]; onClose: () => void; onDone?: () => void }) {
  const structureRes = useGetStructureQuery();
  const [reactivate] = useReactivateStudentsMutation();
  const { push } = useToast();
  const { busy, error, run } = useSave(onClose);
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [problem, setProblem] = useState<{ field: "class" | "section"; message: string } | null>(null);
  const classes = structureRes.data?.data.classes ?? [];
  const klass = classes.find((c) => c.id === classId);
  // The class is chosen; a parent's number another student has is asked about next, in this dialog's place.
  const [relating, setRelating] = useState<{ placement: ReactivatePlacement; needs: RelationNeed[] } | null>(null);
  // Or, first, a returning student's old roll number that is another student's now: their new one is asked.
  const [rolling, setRolling] = useState<{ placement: ReactivatePlacement; needs: RollNumberNeed[] } | null>(null);
  const one = students.length === 1 ? students[0] : null;

  async function send() {
    setProblem(null);
    if (!klass) return setProblem({ field: "class", message: "Choose the class" });
    if (klass.sections.length > 0 && !sectionId) return setProblem({ field: "section", message: "Choose the section" });
    const placement = { classId: klass.id, ...(sectionId ? { sectionId } : {}) };
    await run(async () => {
      try {
        const res = await reactivate({ ids: students.map((s) => s.id), placement }).unwrap();
        push("success", res.message ?? "Active again");
        onDone?.();
      } catch (err) {
        const needs = relationNeeds(err);
        if (needs) setRelating({ placement, needs });
        const rolls = rollNumberNeeds(err);
        if (rolls) setRolling({ placement, needs: rolls });
        throw err;
      }
    });
  }

  if (rolling) return <RollNumberDialog ids={students.map((s) => s.id)} placement={rolling.placement} needs={rolling.needs} onClose={onClose} onDone={onDone} />;
  if (relating) return <RelationDialog ids={students.map((s) => s.id)} placement={relating.placement} needs={relating.needs} onClose={onClose} onDone={onDone} />;

  return (
    <AppModal
      title={one ? `Where does ${one.name} study this year?` : "Where do these students study this year?"}
      icon={UserCheck}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" isPending={busy} onPress={() => void send()}>
            Make active
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        {one ? `${one.name} has` : `${namesPreview(students.map((s) => s.name))} have`} no class in this academic year (they left earlier), so choose where to put them. Their old classes stay in their history.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="placement-class" label="Class" error={problem?.field === "class" ? problem.message : undefined}>
          <Select
            id="placement-class"
            aria-label="Class"
            value={classId}
            options={classes.map((c) => ({ value: c.id, label: c.name }))}
            placeholder="Pick the class"
            onChange={(id) => {
              setClassId(id);
              const picked = classes.find((c) => c.id === id);
              setSectionId(picked?.sections.length === 1 ? picked.sections[0].id : "");
            }}
          />
        </Field>
        {/* A class with one section is just the class: the section is chosen with it. */}
        {klass && klass.sections.length > 1 && (
          <Field id="placement-section" label="Section" error={problem?.field === "section" ? problem.message : undefined}>
            <Select
              id="placement-section"
              aria-label="Section"
              value={sectionId}
              options={klass.sections.map((s) => ({ value: s.id, label: `Section ${s.name}` }))}
              placeholder="Pick the section"
              onChange={setSectionId}
            />
          </Field>
        )}
      </div>
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
