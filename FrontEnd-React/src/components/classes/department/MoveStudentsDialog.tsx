import { useState } from "react";
import { Users } from "lucide-react";
import { Button } from "@heroui/react";
import { useGetSectionStudentsQuery, useUpdateSectionMutation } from "../../../redux/api/academicsApi";
import { useGetCapacityQuery } from "../../../redux/api/studentsApi";
import type { SectionInput, SectionItem } from "../../../types";
import { plural, sectionedName } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { cn } from "../../../utils/helpers";
import { AppModal, CancelButton, ModalError } from "../../ui/AppModal";
import { Field } from "../../ui/Field";
import { Select } from "../../ui/Select";
import { Skeleton } from "../../ui/Skeleton";
import { useToast } from "../../ui/toast-context";
import { StudentTags } from "../../students/StudentTags";

/**
 * A section is being given fewer seats than it has students, and the class has another section: this says how many are too many and shows
 * every student of the section, so the school chooses who moves (the last roll numbers are ticked to begin with) and where. Saving moves
 * them and saves the section's new seats (and whatever else was changed in it) in one request. Cancel changes nothing.
 */
export function MoveStudentsDialog({
  className,
  section,
  others,
  changes,
  onClose,
  onSaved,
}: {
  className: string;
  section: SectionItem;
  /** The class's other sections. */
  others: SectionItem[];
  /** What the Save was sending for this section; its seats are the new number. */
  changes: Partial<SectionInput> & { capacity: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const { push } = useToast();
  const [update, { isLoading: busy }] = useUpdateSectionMutation();
  const students = useGetSectionStudentsQuery(section.id, { refetchOnMountOrArgChange: true });
  const capacity = useGetCapacityQuery();
  const [to, setTo] = useState(others.length === 1 ? others[0].id : "");
  // What the person ticked; null while they changed nothing (then the last ones by roll number are ticked).
  const [ticked, setTicked] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const list = students.data?.data;
  const name = sectionedName(className, section.name, 2);
  const needed = list ? Math.max(0, list.length - changes.capacity) : 0;
  // A column of dashes says nothing: roll numbers are shown only when somebody has one.
  const numbered = !!list?.some((s) => s.rollNumber !== null);
  const chosen = ticked ?? (list && needed > 0 ? list.slice(-needed).map((s) => s.id) : []);
  const enough = chosen.length >= needed && chosen.length > 0;
  const target = others.find((s) => s.id === to);
  const loads = capacity.data?.data.sections;
  const studentsOf = (id: string) => loads?.find((s) => s.sectionId === id)?.enrolled ?? 0;
  const together = target && loads ? studentsOf(target.id) + chosen.length : 0;
  const grows = !!target && target.capacity !== null && together > target.capacity;

  const toggle = (id: string) => {
    setProblem(null);
    setTicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  };

  async function confirm() {
    if (busy || !list) return;
    if (!target) {
      setProblem("Choose the section they move to.");
      return;
    }
    if (!enough) {
      setProblem(`Choose at least ${plural(needed, "student")} to move.`);
      return;
    }
    setProblem(null);
    try {
      await update({ id: section.id, ...changes, move: { to: target.id, studentIds: chosen } }).unwrap();
      push("success", `${plural(chosen.length, "student")} moved to ${sectionedName(className, target.name, 2)}. ${name} now has ${plural(changes.capacity, "seat")}`);
      onSaved();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not move the students. Please try again.");
    }
  }

  return (
    <AppModal
      title={list ? `${name} has ${plural(list.length, "student")}` : name}
      icon={Users}
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="primary" isPending={busy} isDisabled={!list} onPress={confirm}>
            {chosen.length > 0 ? `Move ${plural(chosen.length, "student")} and save` : "Move and save"}
          </Button>
        </>
      }
    >
      {!list ? (
        students.error ? (
          <ModalError message={getApiError(students.error)?.message ?? "Could not read the students of this section."} />
        ) : (
          <div aria-busy="true">
            <Skeleton className="h-40 rounded-xl" />
          </div>
        )
      ) : (
        <div className="space-y-4 text-sm">
          <p className="rounded-xl bg-warning-soft px-3.5 py-3 font-semibold text-foreground">
            {plural(changes.capacity, "seat")} {changes.capacity === 1 ? "is" : "are"} not enough: move at least {plural(needed, "student")} to another section.
          </p>

          {others.length === 1 ? (
            <p className="text-foreground-muted">
              They move to{" "}
              <span className="font-semibold text-foreground">
                {sectionedName(className, others[0].name, 2)}
              </span>
              .
            </p>
          ) : (
            <Field id="move-students-to" label="Move them to">
              <Select
                id="move-students-to"
                value={to}
                placeholder="Choose a section"
                options={others.map((s) => ({ value: s.id, label: `Section ${s.name} (${plural(studentsOf(s.id), "student")}${s.capacity !== null ? ` of ${s.capacity} seats` : ""})` }))}
                onChange={(value) => {
                  setTo(value);
                  setProblem(null);
                }}
              />
            </Field>
          )}

          <div>
            <p className="mb-1.5 flex items-center justify-between gap-3 font-semibold text-foreground">
              Who moves
              <span aria-live="polite" className={cn("text-xs", chosen.length >= needed ? "text-success" : "text-danger")}>
                {chosen.length} of {needed} needed
              </span>
            </p>
            <ul aria-label={`Students of ${name}`} className="max-h-64 divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {list.map((student) => {
                const on = chosen.includes(student.id);
                return (
                  <li key={student.id}>
                    <label className={cn("flex cursor-pointer items-center gap-3 px-3.5 py-2.5 transition-colors", on ? "bg-primary-soft/60" : "hover:bg-surface-muted")}>
                      <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={on} onChange={() => toggle(student.id)} />
                      {numbered && (
                        <span className="min-w-14 shrink-0 text-xs font-semibold tabular-nums text-foreground-muted">{student.rollNumber === null ? "-" : `Roll ${student.rollNumber}`}</span>
                      )}
                      <span className="flex min-w-0 items-center min-w-0 flex-1 font-medium text-foreground">
<span className="truncate">{student.name}</span>
<StudentTags id={student.id} />
</span>
                      <span className="shrink-0 text-xs text-foreground-muted">{student.admissionNumber}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>

          {grows && (
            <p className="text-foreground-muted">
              {sectionedName(className, target!.name, 2)} will then have {together} seats.
            </p>
          )}
        </div>
      )}
      <ModalError message={problem} />
    </AppModal>
  );
}
