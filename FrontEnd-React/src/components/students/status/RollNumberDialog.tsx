import { useState } from "react";
import { Hash } from "lucide-react";
import { Button } from "@heroui/react";
import { MAX_ROLL_DIGITS, MAX_ROLL_NUMBER } from "../../../constants/students";
import { useReactivateStudentsMutation } from "../../../redux/api/studentsApi";
import type { ReactivatePlacement, ReactivateRollNumber, RelationNeed, RollNumberNeed } from "../../../types";
import { useGuardedSave } from "../../../hooks/useGuardedSave";
import { useSave } from "../../classes/useSave";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { useToast } from "../../ui/toast-context";
import { RelationDialog } from "./RelationDialog";
import { relationNeeds } from "./relationNeeds";

/**
 * Make active, when a returning student's old roll number was given to another student while they were away (2026-12-27, owner): they
 * come back only with a new one. Each box starts at the next number in their section's pattern; any free number may be typed.
 */
export function RollNumberDialog({
  ids,
  placement,
  needs,
  onClose,
  onDone,
}: {
  ids: string[];
  placement?: ReactivatePlacement;
  needs: RollNumberNeed[];
  onClose: () => void;
  onDone?: () => void;
}) {
  const [reactivate] = useReactivateStudentsMutation();
  const { push } = useToast();
  const { busy, error, run } = useSave(onClose);
  // The server asks next how a parent's shared number is related: that window takes over, with these roll numbers kept.
  const [relating, setRelating] = useState<{ needs: RelationNeed[]; rollNumbers: ReactivateRollNumber[] } | null>(null);
  const [rolls, setRolls] = useState<Record<string, string>>(() => Object.fromEntries(needs.map((n) => [n.studentId, n.nextRollNumber === null ? "" : String(n.nextRollNumber)])));

  const problemOf = (n: RollNumberNeed): string | null => {
    const typed = rolls[n.studentId] ?? "";
    if (!/^\d+$/.test(typed) || Number(typed) < 1 || Number(typed) > MAX_ROLL_NUMBER) return "Enter the roll number";
    if (Number(typed) === n.rollNumber) return `Roll number ${n.rollNumber} is ${n.takenBy}'s now`;
    const twin = needs.find((o) => o.studentId !== n.studentId && o.place === n.place && rolls[o.studentId] === typed);
    return twin ? `${twin.name} has this number in this window too` : null;
  };
  const problem = needs.map(problemOf).find(Boolean) ?? null;
  const { guard, message } = useGuardedSave(problem ? `Give every student a free roll number first: ${problem.toLowerCase()}` : null, "roll-problem");

  const send = () =>
    run(async () => {
      const rollNumbers = needs.map((n) => ({ studentId: n.studentId, rollNumber: Number(rolls[n.studentId]) }));
      try {
        const res = await reactivate({ ids, ...(placement ? { placement } : {}), rollNumbers }).unwrap();
        push("success", res.message ?? "Active again");
        onDone?.();
      } catch (err) {
        const relations = relationNeeds(err);
        if (relations) setRelating({ needs: relations, rollNumbers });
        throw err;
      }
    });

  if (relating) return <RelationDialog ids={ids} placement={placement} rollNumbers={relating.rollNumbers} needs={relating.needs} onClose={onClose} onDone={onDone} />;

  return (
    <AppModal
      title={needs.length === 1 ? "Give a new roll number" : "Give new roll numbers"}
      icon={Hash}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" isPending={busy} onPress={guard(() => void send())}>
            Make active
          </Button>
        </>
      }
    >
      {needs.map((n) => (
        <div key={n.studentId} className="space-y-2">
          <p className="text-sm text-foreground">
            Roll number <span className="font-semibold">{n.rollNumber}</span> of {n.place} is now <span className="font-semibold">{n.takenBy}</span>'s.
          </p>
          <Field id={`roll-${n.studentId}`} label={`New roll number for ${n.name}`} error={rolls[n.studentId] !== undefined && rolls[n.studentId] !== "" ? (problemOf(n) ?? undefined) : undefined}>
            <Input
              id={`roll-${n.studentId}`}
              icon={Hash}
              inputMode="numeric"
              autoComplete="off"
              maxLength={MAX_ROLL_DIGITS}
              value={rolls[n.studentId] ?? ""}
              onChange={(e) => setRolls((r) => ({ ...r, [n.studentId]: e.target.value.replace(/\D/g, "") }))}
            />
          </Field>
        </div>
      ))}
      {message}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
