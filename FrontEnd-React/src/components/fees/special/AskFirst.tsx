import { BadgeCheck, RotateCcw, Undo2 } from "lucide-react";
import type { SpecialFeesDecision, SpecialFeesStudent } from "../../../types";
import { plural } from "../../../utils/academics";
import { rupees } from "../../../utils/fees";
import { ConfirmModal } from "../../classes/ConfirmModal";
import type { Decide } from "./useDecide";

/** Whom it is about. The amounts are said when the screen has them. */
type Subject = Pick<SpecialFeesStudent, "studentId" | "name" | "from"> & Partial<Pick<SpecialFeesStudent, "total" | "classTotal">>;
export interface Ask {
  what: "keep" | "stop" | "back";
  students: Subject[];
  /** What was decided for them until now. */
  was: SpecialFeesDecision["was"];
}

const NO_CLASS_FEES = "Their class has no fees yet. Set the class's fees first.";
/** What going back to the class fees does to one student's fees. */
function change({ total, classTotal }: Subject): string | null {
  if (total === undefined || classTotal === undefined) return null;
  if (classTotal === null) return "class fees not set yet";
  return classTotal === total ? `${rupees(total)}, on the class's days` : `${rupees(total)} now, ${rupees(classTotal)} with the class fees`;
}

/** Keeping the fees of many at once, and any change of what a family pays, is asked about first. */
export function AskFirst({ ask: { what, students, was }, decide, onClose }: { ask: Ask; decide: Decide; onClose: () => void }) {
  const one = students.length === 1 ? students[0] : null;
  const who = one ? one.name : plural(students.length, "student");
  const words = {
    keep: { title: `Keep special fees for ${who}?`, confirm: "Keep them", icon: BadgeCheck },
    stop: { title: `Use class fees for ${who}?`, confirm: "Use class fees", icon: RotateCcw },
    back: { title: `Bring back special fees for ${who}?`, confirm: "Bring them back", icon: Undo2 },
  }[what];
  const lines = students.flatMap((x) => {
    const line = what === "stop" ? change(x) : what === "keep" && x.total !== undefined ? rupees(x.total) : null;
    return line ? [{ id: x.studentId, name: x.name, line }] : [];
  });

  return (
    <ConfirmModal
      title={words.title}
      confirmLabel={words.confirm}
      icon={words.icon}
      tone="primary"
      problem={what === "stop" && students.every((x) => x.classTotal === null) ? NO_CLASS_FEES : null}
      onClose={onClose}
      onConfirm={() => decide(students.map((x) => x.studentId), what !== "stop", was)}
    >
      {lines.length > 0 && (
        <ul className="max-h-56 space-y-1 overflow-y-auto text-foreground">
          {lines.map((x) => (
            <li key={x.id}>
              {x.name}: <span className="tabular-nums">{x.line}</span>
            </li>
          ))}
        </ul>
      )}
      {what === "keep" && <p>They'll go on paying these fees.</p>}
      {what === "stop" && <p>Their own fees, concession and payment days end. The bus fee and anything already paid stay.</p>}
      {what === "back" && <p>They'll pay as they did in {students[0].from}, instead of the class fees.</p>}
      <p>You can change this later.</p>
    </ConfirmModal>
  );
}
