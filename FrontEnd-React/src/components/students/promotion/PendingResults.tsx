import { useState } from "react";
import { useGetPendingResultsQuery, usePromoteClassMutation, useResolveResultMutation } from "../../../redux/api/studentsApi";
import type { PendingResult } from "../../../types";
import { plural, sectionedName } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";
import { useToast } from "../../ui/toast-context";

type Problem = { message: string; full: boolean } | null;

const problemOf = (err: unknown): Problem => {
  const e = getApiError(err);
  return { message: e?.message ?? "Could not save. Please try again.", full: e?.code === "SECTION_FULL" };
};

/**
 * Promotion, after the new year has started: the students nobody has promoted yet (or whose result had not come) are in the same class.
 * The school admin sends a whole class up with one button, or one student (Promote / Stay, with the percent if they like); the last
 * class is said for each student. Nothing to show draws nothing.
 */
export function PendingResults({ mayEnter }: { mayEnter: boolean }) {
  const items = useGetPendingResultsQuery().data?.data.items ?? [];
  if (items.length === 0) return null;
  const classes = new Map<string, PendingResult[]>();
  for (const item of items) classes.set(item.classId, [...(classes.get(item.classId) ?? []), item]);
  return (
    <section aria-label="Not promoted yet" className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-background px-4 py-3">
        <h2 className="text-section-heading">Not promoted yet</h2>
        <p className="text-xs font-semibold text-foreground-muted">{plural(items.length, "student")}</p>
      </div>
      {[...classes.entries()].map(([classId, mine]) => (
        <ClassGroup key={classId} classId={classId} items={mine} mayEnter={mayEnter} />
      ))}
    </section>
  );
}

function ClassGroup({ classId, items, mayEnter }: { classId: string; items: PendingResult[]; mayEnter: boolean }) {
  const { push } = useToast();
  const [promote, { isLoading }] = usePromoteClassMutation();
  const [toClassId, setToClassId] = useState("");
  const [problem, setProblem] = useState<Problem>(null);
  const { className, nextClassName } = items[0];
  const choices = items[0].choices ?? [];

  async function promoteAll(allowOverCapacity = false) {
    setProblem(null);
    try {
      const res = await promote({ classId, ...(toClassId ? { toClassId } : {}), allowOverCapacity }).unwrap();
      push("success", res.message ?? "Promoted");
    } catch (err) {
      setProblem(problemOf(err));
    }
  }

  return (
    <div role="group" aria-label={className} className="border-t border-border first-of-type:border-t-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <h3 className="text-sm font-bold text-foreground">{className}</h3>
        {mayEnter && nextClassName && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {choices.length > 0 && (
              <div className="w-52">
                <Select id={`all-move-to-${classId}`} aria-label={`All of ${className} move to`} value={toClassId} placeholder="Moves to…" options={choices.map((c) => ({ value: c.classId, label: c.className }))} onChange={setToClassId} />
              </div>
            )}
            <Button size="sm" disabled={isLoading || (choices.length > 0 && !toClassId)} onClick={() => void promoteAll()}>
              Promote all of {className}
            </Button>
          </div>
        )}
        {problem && (
          <div className="flex w-full flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-danger">
              {problem.message}
            </p>
            {problem.full && (
              <Button size="sm" variant="outline" aria-label={`${className}: Move anyway`} disabled={isLoading} onClick={() => void promoteAll(true)}>
                Move anyway
              </Button>
            )}
          </div>
        )}
      </div>
      <ul className="divide-y divide-surface-muted border-t border-surface-muted">
        {items.map((item) => (
          <Row key={`${item.batchId}:${item.studentId}`} item={item} mayEnter={mayEnter} />
        ))}
      </ul>
    </div>
  );
}

function Row({ item, mayEnter }: { item: PendingResult; mayEnter: boolean }) {
  const { push } = useToast();
  const [resolve, { isLoading }] = useResolveResultMutation();
  const [percent, setPercent] = useState("");
  const choices = item.choices ?? [];
  const [classId, setClassId] = useState("");
  const [problem, setProblem] = useState<Problem>(null);
  // From the last class nobody is moved up: the student passed, and leaves from their own page.
  const up = item.nextClassName ? "Promote" : "Passed";

  async function enter(passed: boolean, allowOverCapacity = false) {
    setProblem(null);
    try {
      const res = await resolve({ batchId: item.batchId, studentId: item.studentId, passed, ...(percent === "" ? {} : { percent: Number(percent) }), ...(passed && classId ? { classId } : {}), allowOverCapacity }).unwrap();
      push("success", res.message ?? "Saved");
    } catch (err) {
      setProblem(problemOf(err));
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-sm">
      <div className="min-w-40 flex-1">
        <span className="block font-semibold text-foreground">{item.name}</span>
        <span className="block font-mono text-xs text-foreground-muted">{item.admissionNumber}</span>
      </div>
      <span className="font-semibold text-foreground-muted">{sectionedName(item.className, item.sectionName, item.sectionCount)}</span>
      {mayEnter && (
        <div className="flex flex-wrap items-center gap-2">
          <Input type="number" min={0} max={100} aria-label={`${item.name}: percent`} placeholder="%" value={percent === "" && item.percent !== null ? String(item.percent) : percent} onChange={(e) => setPercent(e.target.value)} className="w-20" />
          {choices.length > 0 && (
            <div className="w-52">
              <Select id={`moves-to-${item.studentId}`} aria-label={`${item.name}: moves to`} value={classId} placeholder="Moves to…" options={choices.map((c) => ({ value: c.classId, label: c.className }))} onChange={setClassId} />
            </div>
          )}
          <Button size="sm" aria-label={`${item.name}: ${up}`} disabled={isLoading || (choices.length > 0 && !classId)} onClick={() => void enter(true)}>
            {up}
          </Button>
          <Button size="sm" variant="outline" aria-label={`${item.name}: Stay`} disabled={isLoading} onClick={() => void enter(false)}>
            Stay
          </Button>
        </div>
      )}
      {problem && (
        <div className="flex w-full flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-danger">
            {problem.message}
          </p>
          {problem.full && (
            <Button size="sm" variant="outline" aria-label={`${item.name}: Move anyway`} disabled={isLoading} onClick={() => void enter(true, true)}>
              Move anyway
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
