import { useState } from "react";
import type { ClassChoice, ResultRuleInput } from "../../../types";
import { plural } from "../../../utils/academics";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";

const TYPED = "typed";
const NOBODY = "none";

/**
 * How the results decide: the exam they are read from (or only the percents typed in the list), the percent a pass needs, and up to which
 * class nobody is made to stay ("no child fails up to Class 5"). The same line on the list before the year ends and after the new one began.
 * Give it a new `key` when what is saved changes.
 */
export function ResultRule({
  id,
  exams,
  saved,
  classes,
  typedNow = 0,
  hold,
  busy,
  onCheck,
}: {
  id: string;
  exams: { id: string; name: string }[];
  /** `typed`: no exam was read, and percents were typed by hand. */
  saved: { examId: string | null; typed: boolean; passPercent: number; noStayUpTo: string | null };
  classes: ClassChoice[];
  /** How many percents typed on the page go with the check, and do not count before it. */
  typedNow?: number;
  /** Something is being saved: the results wait for it. */
  hold?: boolean;
  busy: boolean;
  onCheck: (rule: ResultRuleInput) => void;
}) {
  const none = exams.length === 0;
  const first = { examId: none || (saved.typed && !saved.examId) ? TYPED : (saved.examId ?? ""), pass: String(saved.passPercent), upTo: saved.noStayUpTo ?? "" };
  const [examId, setExamId] = useState(first.examId);
  const [pass, setPass] = useState(first.pass);
  const [upTo, setUpTo] = useState(first.upTo);
  const wanted = Number(pass);
  const fits = Number.isInteger(wanted) && wanted >= 1 && wanted <= 100;
  // With percents typed, no exam has to be chosen.
  const source = examId || (typedNow > 0 ? TYPED : "");
  const changed = examId !== first.examId || pass !== first.pass || upTo !== first.upTo;

  return (
    <div role="group" aria-label="Results" className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-foreground">Results from</span>
        {none ? (
          <span className="text-sm text-foreground-muted">the percentages typed below</span>
        ) : (
          <div className="w-56 max-w-full">
            <Select id={`${id}-exam`} aria-label="Exam" value={examId} placeholder="Choose an exam" options={[...exams.map((e) => ({ value: e.id, label: e.name })), { value: TYPED, label: "Only the percentages typed below" }]} onChange={setExamId} />
          </div>
        )}
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor={`${id}-pass`} className="text-sm font-semibold text-foreground">
          Pass %
        </label>
        <Input id={`${id}-pass`} type="number" min={1} max={100} value={pass} aria-invalid={!fits} onChange={(e) => setPass(e.target.value)} className="w-20" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-foreground">Nobody is held back up to</span>
        <div className="w-44">
          <Select
            id={`${id}-no-stay`}
            aria-label="Nobody is held back up to"
            value={upTo}
            placeholder="No class"
            options={[{ value: NOBODY, label: "No class" }, ...classes.map((c) => ({ value: c.classId, label: c.className }))]}
            onChange={(value) => setUpTo(value === NOBODY ? "" : value)}
          />
        </div>
      </div>
      <Button
        variant="outline"
        disabled={!source || !fits || hold}
        loading={busy}
        // The class is said only when it is another one than the saved: left out, it stays as it was.
        onClick={() => onCheck({ examId: source === TYPED ? null : source, passPercent: wanted, ...(upTo !== first.upTo ? { noStayUpTo: upTo || null } : {}) })}
      >
        Check results
      </Button>
      {(typedNow > 0 || changed) && (
        <p role="status" className="w-full text-sm font-semibold text-warning">
          {typedNow > 0 ? `You've typed ${plural(typedNow, "percentage")} that ${typedNow === 1 ? "isn't" : "aren't"} counted yet.` : "Your changes aren't applied yet."} Press Check results.
        </p>
      )}
    </div>
  );
}
