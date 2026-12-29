import { useState } from "react";
import { CheckCheck, Rocket } from "lucide-react";
import { useGetPendingResultsQuery, usePromoteClassMutation, useResolveResultMutation, useUndoStayMutation } from "../../../redux/api/studentsApi";
import type { PendingResult, PendingResults as PendingResultsData } from "../../../types";
import { plural, sectionedName } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { ConfirmModal } from "../../classes/ConfirmModal";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";
import { useToast } from "../../ui/toast-context";
import { wholeSchool } from "../../../utils/promotion";
import { PassOutDialog } from "./PromotionDialogs";
import { PromoteSchoolDialog } from "./PromoteSchoolDialog";

const problemOf = (err: unknown) => getApiError(err)?.message ?? "Could not save. Please try again.";
/** The class chosen, else the one suggested ("" while one has to be chosen); said to the server only where there is a choice. */
const goesTo = (item: PendingResult, chosen: string) => ((item.choices ?? []).length > 0 ? chosen || (item.nextClassId ?? "") : "");
/** Nothing above their class: who passed leaves the school. */
const isLast = (item: PendingResult) => !item.nextClassName && (item.choices ?? []).length === 0 && !item.blocked;
const mustChoose = (item: PendingResult, chosen: string) => (item.choices ?? []).length > 0 && !goesTo(item, chosen);

/**
 * Promotion, after the new year has started: the students nobody has promoted yet (or whose result had not come) are in the same class.
 * The school admin sends the whole school up with one button (`PromoteSchoolDialog`), a whole class with one (both asked about first), or one student (Promote / Stay, with the percent if they like). Who
 * passed the last class leaves the school (Passed, All passed), asked about first. A Stay pressed by mistake is taken back below. Nothing to show draws nothing.
 */
export function PendingResults({ mayEnter }: { mayEnter: boolean }) {
  const [asking, setAsking] = useState(false);
  const data = useGetPendingResultsQuery().data?.data;
  const items = data?.items ?? [];
  const stayed = data?.stayed ?? [];
  if (items.length === 0 && (stayed.length === 0 || !mayEnter) && !asking) return null;
  const classes = new Map<string, PendingResult[]>();
  for (const item of items) classes.set(item.classId, [...(classes.get(item.classId) ?? []), item]);
  return (
    <section aria-label="Not promoted yet" className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-background px-4 py-3">
        <h2 className="text-section-heading">Not promoted yet</h2>
        {items.length > 0 && <p className="text-xs font-semibold text-foreground-muted">{plural(items.length, "student")}</p>}
        {/* With one class to send up, its own button does it. */}
        {mayEnter && wholeSchool(items).going.length > 1 && (
          <Button size="sm" className="ml-auto" onClick={() => setAsking(true)}>
            <Rocket className="size-4" aria-hidden />
            Promote the whole school
          </Button>
        )}
      </div>
      {asking && <PromoteSchoolDialog items={items} onClose={() => setAsking(false)} />}
      {[...classes.entries()].map(([classId, mine]) => (
        <ClassGroup key={classId} classId={classId} items={mine} mayEnter={mayEnter} />
      ))}
      {mayEnter && stayed.length > 0 && <Stayed items={stayed} />}
    </section>
  );
}

/** Who was told to stay since the year started, folded away: Undo puts them back in the list above. */
function Stayed({ items }: { items: NonNullable<PendingResultsData["stayed"]> }) {
  const { push } = useToast();
  const [undo, { isLoading }] = useUndoStayMutation();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <details className="border-t border-border">
      <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold text-foreground-muted">{plural(items.length, "student")} marked Stay</summary>
      {problem && (
        <p role="alert" className="px-4 pb-2 text-sm text-danger">
          {problem}
        </p>
      )}
      <ul className="divide-y divide-surface-muted border-t border-surface-muted">
        {items.map((item) => (
          <li key={`${item.batchId}:${item.studentId}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-sm">
            <span className="min-w-40 flex-1 font-semibold text-foreground">{item.name}</span>
            <span className="text-foreground-muted">Stays in {item.className}</span>
            <Button
              size="sm"
              variant="outline"
              aria-label={`${item.name}: Undo Stay`}
              disabled={isLoading}
              onClick={async () => {
                setProblem(null);
                try {
                  const res = await undo({ batchId: item.batchId, studentId: item.studentId }).unwrap();
                  push("success", res.message ?? "Undone");
                } catch (err) {
                  setProblem(problemOf(err));
                }
              }}
            >
              Undo
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function ClassGroup({ classId, items, mayEnter }: { classId: string; items: PendingResult[]; mayEnter: boolean }) {
  const { push } = useToast();
  const [promote] = usePromoteClassMutation();
  const [toClassId, setToClassId] = useState("");
  const { className, nextClassName, blocked } = items[0];
  const choices = items[0].choices ?? [];
  const goes = goesTo(items[0], toClassId);
  const goesName = choices.find((c) => c.classId === goes)?.className ?? nextClassName;
  const [asking, setAsking] = useState<"promote" | "passed" | null>(null);

  return (
    <div role="group" aria-label={className} className="border-t border-border first-of-type:border-t-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <h3 className="text-sm font-bold text-foreground">{className}</h3>
        {mayEnter && !blocked && (nextClassName || choices.length > 0) && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {choices.length > 0 && (
              <div className="w-52">
                <Select id={`all-move-to-${classId}`} aria-label={`All of ${className} move to`} value={goes} placeholder="Moves to…" options={choices.map((c) => ({ value: c.classId, label: c.className }))} onChange={setToClassId} />
              </div>
            )}
            <Button size="sm" disabled={mustChoose(items[0], toClassId)} onClick={() => setAsking("promote")}>
              Promote all of {className}
            </Button>
          </div>
        )}
        {mayEnter && isLast(items[0]) && (
          <Button size="sm" className="ml-auto" onClick={() => setAsking("passed")}>
            All of {className} passed
          </Button>
        )}
        {asking === "passed" && <PassOutDialog students={items} whole onClose={() => setAsking(null)} />}
        {asking === "promote" && (
          <ConfirmModal
            title={`Promote all of ${className}?`}
            confirmLabel={`Promote ${plural(items.length, "student")}`}
            icon={CheckCheck}
            tone="primary"
            onClose={() => setAsking(null)}
            onConfirm={async () => {
              const res = await promote({ classId, ...(goes ? { toClassId: goes } : {}) }).unwrap();
              push("success", res.message ?? "Promoted");
            }}
          >
            <p>
              <strong className="text-foreground">{plural(items.length, "student")}</strong> of {className} {items.length === 1 ? "moves" : "move"} to {goesName} now.
            </p>
            <p>Did somebody not pass? Close this and press Stay for them first.</p>
          </ConfirmModal>
        )}
        {blocked && <p className="w-full text-sm text-foreground-muted">{blocked}</p>}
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
  const [problem, setProblem] = useState<string | null>(null);
  const goes = goesTo(item, classId);
  const [asking, setAsking] = useState(false);
  const last = isLast(item);
  const up = last ? "Passed" : "Promote";

  async function enter(passed: boolean) {
    setProblem(null);
    try {
      const res = await resolve({ batchId: item.batchId, studentId: item.studentId, passed, ...(percent === "" ? {} : { percent: Number(percent) }), ...(passed && goes ? { classId: goes } : {}) }).unwrap();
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
              <Select id={`moves-to-${item.studentId}`} aria-label={`${item.name}: moves to`} value={goes} placeholder="Moves to…" options={choices.map((c) => ({ value: c.classId, label: c.className }))} onChange={setClassId} />
            </div>
          )}
          <Button size="sm" aria-label={`${item.name}: ${up}`} disabled={isLoading || !!item.blocked || mustChoose(item, classId)} onClick={() => (last ? setAsking(true) : void enter(true))}>
            {up}
          </Button>
          <Button size="sm" variant="outline" aria-label={`${item.name}: Stay`} disabled={isLoading} onClick={() => void enter(false)}>
            Stay
          </Button>
        </div>
      )}
      {asking && <PassOutDialog students={[item]} whole={false} percent={percent === "" ? undefined : Number(percent)} onClose={() => setAsking(false)} />}
      {problem && (
        <p role="alert" className="w-full text-sm text-danger">
          {problem}
        </p>
      )}
    </li>
  );
}
