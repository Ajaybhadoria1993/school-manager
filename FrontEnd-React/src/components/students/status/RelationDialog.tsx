import { useState } from "react";
import { Phone, Users } from "lucide-react";
import { Button } from "@heroui/react";
import { useReactivateStudentsMutation } from "../../../redux/api/studentsApi";
import { mobileDigits } from "../../../utils/students";
import { isIndianMobile } from "../../../utils/validators";
import type { ReactivatePlacement, ReactivateRelation, ReactivateRollNumber, RelationNeed } from "../../../types";
import { useSave } from "../../classes/useSave";
import { AppModal, ModalError } from "../../ui/AppModal";
import { ChipPicker } from "../../ui/ChipPicker";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { useToast } from "../../ui/toast-context";
import { FamilyRelationSelect } from "../FamilyRelationSelect";
import { useGuardedSave } from "../../../hooks/useGuardedSave";

type Answer = { related?: boolean; familyRelation: string; mobile: string };

/**
 * Make active, when a student's parent's number is also on a student nobody said they are related to (the owner, 2026-12-20): say how they
 * are related, or give this one another number (each family needs its own for the parent app login).
 */
export function RelationDialog({
  ids,
  placement,
  rollNumbers,
  needs,
  onClose,
  onDone,
}: {
  ids: string[];
  placement?: ReactivatePlacement;
  /** New roll numbers given in the window before (a returning student whose old one is another's now). */
  rollNumbers?: ReactivateRollNumber[];
  needs: RelationNeed[];
  onClose: () => void;
  onDone?: () => void;
}) {
  const [reactivate] = useReactivateStudentsMutation();
  const { push } = useToast();
  const { busy, error, run } = useSave(onClose);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const answerOf = (id: string): Answer => answers[id] ?? { familyRelation: "", mobile: "" };
  const change = (id: string, patch: Partial<Answer>) => setAnswers((a) => ({ ...a, [id]: { ...(a[id] ?? { familyRelation: "", mobile: "" }), ...patch } }));
  const answered = needs.every((n) => {
    if (n.known) return true;
    const a = answerOf(n.studentId);
    return a.related === true ? !!a.familyRelation : a.related === false && isIndianMobile(a.mobile);
  });

  const { guard, message } = useGuardedSave(answered ? null : "Answer for every student first (related or not, and the relation or another number)", "relation-problem");
  const send = () =>
    run(async () => {
      const relations: ReactivateRelation[] = needs.map((n) => {
        if (n.known) return { studentId: n.studentId, seen: true };
        const a = answerOf(n.studentId);
        return a.related ? { studentId: n.studentId, familyRelation: a.familyRelation } : { studentId: n.studentId, mobile: a.mobile };
      });
      const res = await reactivate({ ids, ...(placement ? { placement } : {}), ...(rollNumbers ? { rollNumbers } : {}), relations }).unwrap();
      push("success", res.message ?? "Active again");
      onDone?.();
    });

  return (
    <AppModal
      title={needs.every((n) => n.known) ? "Same number as another student" : "Are the children related?"}
      icon={Users}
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
      {needs.map((n) => {
        const a = answerOf(n.studentId);
        const question = `Is ${n.name} related to ${n.others.join(", ")}?`;
        if (n.known) {
          return (
            <p key={n.studentId} className="text-sm text-foreground">
              {n.parent}'s number is also on <span className="font-semibold">{n.others.join(", ")}</span>.
            </p>
          );
        }
        return (
          <div key={n.studentId} className="space-y-3">
            <p className="text-sm text-foreground-muted">
              {n.parent}'s number is also on {n.others.join(", ")}.
            </p>
            <p className="text-sm font-semibold text-foreground">{question}</p>
            <ChipPicker
              label={question}
              value={a.related === undefined ? "" : a.related ? "yes" : "no"}
              options={[
                { value: "yes", label: "Yes", tone: "success" },
                { value: "no", label: "No" },
              ]}
              onChange={(v) => change(n.studentId, { related: v === "yes" })}
            />
            {a.related === true && (
              <Field id={`relation-${n.studentId}`} label="Relation with them">
                <FamilyRelationSelect id={`relation-${n.studentId}`} value={a.familyRelation} onChange={(familyRelation) => change(n.studentId, { familyRelation })} />
              </Field>
            )}
            {a.related === false && (
              <Field id={`mobile-${n.studentId}`} label={`Another number for ${n.name}'s parent`} hint="They are not related, so this student needs a number of their own for the parent login.">
                <Input
                  id={`mobile-${n.studentId}`}
                  icon={Phone}
                  prefix="+91"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={10}
                  value={a.mobile}
                  onChange={(e) => change(n.studentId, { mobile: mobileDigits(e.target.value) })}
                />
              </Field>
            )}
          </div>
        );
      })}
      {message}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
