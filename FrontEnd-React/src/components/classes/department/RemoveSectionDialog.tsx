import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@heroui/react";
import { useDeleteSectionMutation } from "../../../redux/api/academicsApi";
import { useGetCapacityQuery } from "../../../redux/api/studentsApi";
import type { SectionItem } from "../../../types";
import { plural, sectionedName } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Field } from "../../ui/Field";
import { Select } from "../../ui/Select";
import { Skeleton } from "../../ui/Skeleton";
import { useToast } from "../../ui/toast-context";

/**
 * The bin of a section. A section with students is never just deleted: this says how many it has and asks which section of the class they
 * go to (the only other one is already chosen), then moves them there and deletes it in one request. An empty section is only asked about.
 * How many students there are is read when the window opens.
 */
export function RemoveSectionDialog({ className, section, others, onClose }: { className: string; section: SectionItem; /** The class's other sections. */ others: SectionItem[]; onClose: () => void }) {
  const { push } = useToast();
  const [remove, { isLoading: busy }] = useDeleteSectionMutation();
  const capacity = useGetCapacityQuery();
  const [chosen, setChosen] = useState(others.length === 1 ? others[0].id : "");
  const [problem, setProblem] = useState<string | null>(null);

  const loads = capacity.data?.data.sections;
  const studentsOf = (id: string) => loads?.find((s) => s.sectionId === id)?.enrolled ?? 0;
  const students = loads ? studentsOf(section.id) : null;
  const move = (students ?? 0) > 0;
  const target = others.find((s) => s.id === chosen);
  const name = sectionedName(className, section.name, 2);
  // What the chosen section will hold, when it is more than its seats (its seats then grow).
  const together = target && students ? studentsOf(target.id) + students : 0;
  const grows = !!target && target.capacity !== null && together > target.capacity;

  async function confirm() {
    if (busy || students === null) return;
    if (move && !target) {
      setProblem(others.length === 0 ? "Add another section first: these students need a section to go to." : "Choose the section they move to.");
      return;
    }
    setProblem(null);
    try {
      await remove({ id: section.id, ...(move && target ? { moveTo: target.id } : {}) }).unwrap();
      push("success", move && target ? `${plural(students, "student")} moved to ${sectionedName(className, target.name, 2)}. ${name} deleted` : `${name} deleted`);
      onClose();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not delete the section. Please try again.");
    }
  }

  return (
    <AppModal
      title={move ? `${name} has ${plural(students ?? 0, "student")}` : `Delete ${name}?`}
      icon={Trash2}
      tone="danger"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" isPending={busy} isDisabled={students === null} onPress={confirm}>
            {move ? "Move students and delete" : "Delete section"}
          </Button>
        </>
      }
    >
      {students === null ? (
        capacity.error ? (
          <ModalError message={getApiError(capacity.error)?.message ?? "Could not read the students of this section."} />
        ) : (
          <div aria-busy="true">
            <Skeleton className="h-12 rounded-xl" />
          </div>
        )
      ) : !move ? (
        <p className="text-sm text-foreground-muted">It has no students. This cannot be undone.</p>
      ) : (
        <div className="space-y-4 text-sm text-foreground-muted">
          <p>Move them to another section first. Then Section {section.name} is deleted.</p>
          {others.length === 1 ? (
            <p className="rounded-xl bg-primary-soft px-3.5 py-3 font-semibold text-foreground">
              {students === 1 ? "1 student" : `All ${plural(students, "student")}`} will move to {sectionedName(className, others[0].name, 2)}.
            </p>
          ) : (
            <Field id="move-to-section" label="Move them to">
              <Select
                id="move-to-section"
                value={chosen}
                placeholder="Choose a section"
                options={others.map((s) => ({ value: s.id, label: `Section ${s.name} (${plural(studentsOf(s.id), "student")}${s.capacity !== null ? ` of ${s.capacity} seats` : ""})` }))}
                onChange={(value) => {
                  setChosen(value);
                  setProblem(null);
                }}
              />
            </Field>
          )}
          {grows && (
            <p>
              {sectionedName(className, target!.name, 2)} will then have {together} seats.
            </p>
          )}
        </div>
      )}
      <ModalError message={problem} />
    </AppModal>
  );
}
