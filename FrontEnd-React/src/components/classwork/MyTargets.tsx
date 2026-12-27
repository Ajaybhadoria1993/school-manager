import { useState } from "react";
import { Lock, Plus, Target, X } from "lucide-react";
import { useChangeLock } from "../../hooks/useChangeLock";
import { useGetTargetsQuery, useSaveTargetsMutation } from "../../redux/api/classroomApi";
import type { SubjectTargets, TargetWhen } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { mayChangeNow } from "../../utils/changeRequests";
import { classKey } from "../../utils/teachingProgress";
import { changesSaved, draftOf, isChanged, lineProblem, linesOf, targetLock, targetText, topicsText, WHEN_LABEL, WHEN_OPTIONS, type LineDraft } from "../../utils/targets";
import { TargetRow } from "../progress/ClassTargets";
import { LockedActions } from "../requests/LockedActions";
import { useConfirmUpload } from "../requests/useConfirmUpload";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { DateBox } from "../ui/DateBox";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { LeaveGuard } from "../ui/LeaveGuard";

let made = 0;
const newLine = (): LineDraft => ({ key: `new-${(made += 1)}`, chapters: "", by: "", when: "" });

/** One subject the teacher teaches: its targets, each "how many chapters, by which date, when"; a saved one is locked. */
function TargetCard({ row, canWrite }: { row: SubjectTargets; canWrite: boolean }) {
  const [save, { isLoading }] = useSaveTargetsMutation();
  const lock = useChangeLock(!!row.targetId);
  const confirm = useConfirmUpload();
  const [draft, setDraft] = useState<LineDraft[]>(() => draftOf(row));
  const [error, setError] = useState<string | null>(null);
  // A save (or the list read again) starts again from what is kept.
  const [kept, setKept] = useState(row);
  if (kept !== row) {
    setKept(row);
    setDraft(draftOf(row));
  }

  const target = targetLock(row);
  const state = lock.stateOf(target, !!row.targetId);
  const open = mayChangeNow(state);
  const title = `${row.classLabel}, ${row.subjectName}`;
  const change = (key: string, patch: Partial<LineDraft>) => setDraft((all) => all.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  async function saveNow() {
    try {
      await save({ classId: row.classId, sectionId: row.sectionId, subjectId: row.subjectId, lines: linesOf(draft) }).unwrap();
      lock.refresh();
    } catch (e) {
      setError(getApiError(e)?.message ?? "Could not save the targets.");
    }
  }
  function trySave() {
    const problem = draft.map(lineProblem).find(Boolean);
    setError(problem ?? null);
    if (!problem) confirm.ask("these targets", () => void saveNow(), true);
  }

  const topics = topicsText(row);
  return (
    <Card role="region" aria-label={`Targets of ${title}`} className="flex min-w-0 flex-col gap-3 p-4">
      <LeaveGuard when={canWrite && isChanged(row, draft)} params={["tab", "view"]} />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-bold text-foreground">{title}</h3>
          {topics && <p className="text-sm text-foreground-muted">{topics}</p>}
        </div>
        {row.targetId && !lock.decides && (open ? state === "allowed" && <Badge tone="success">You can change it once</Badge> : <LockedActions state={state} target={target} label={`the targets of ${title}`} />)}
      </div>

      {draft.length === 0 && <p className="text-sm text-foreground-muted">No target yet</p>}
      <ul className="space-y-2">
        {draft.map((d) => {
          const fixed = (!!d.id && !open) || !canWrite;
          if (fixed) {
            return (
              <li key={d.key} className="flex items-center gap-1.5 text-sm">
                {d.id && <Lock className="size-3.5 shrink-0 text-foreground-muted" aria-hidden />}
                <span className="font-semibold text-foreground">{targetText({ chapters: Number(d.chapters), by: d.by })}</span>
                {d.when && <span className="text-foreground-muted">{`· ${WHEN_LABEL[d.when]}`}</span>}
              </li>
            );
          }
          return (
            <li key={d.key} aria-label="Target" className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-2">
              <div className="w-24">
                <Input aria-label="Chapters" placeholder="Chapters" inputMode="numeric" maxLength={2} value={d.chapters} onChange={(e) => change(d.key, { chapters: e.target.value.replace(/\D/g, "") })} />
              </div>
              <div className="w-40">
                <DateBox id={`target-${d.key}-by`} label="Target date" compact value={d.by} onChange={(by) => change(d.key, { by })} />
              </div>
              <div className="min-w-[11rem] flex-1">
                <Select aria-label="When" placeholder="When" value={d.when} options={WHEN_OPTIONS} onChange={(v) => change(d.key, { when: v as TargetWhen })} />
              </div>
              <Button variant="ghost" size="sm" className="h-8 px-2" aria-label="Remove this target" onClick={() => setDraft((all) => all.filter((x) => x.key !== d.key))}>
                <X className="size-4" aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>

      {canWrite && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" size="sm" disabled={draft.length >= 24} onClick={() => setDraft((all) => [...all, newLine()])}>
            <Plus className="size-4" aria-hidden />
            Add target
          </Button>
          {isChanged(row, draft) && (
            <div className="flex gap-2">
              <Button variant="ghost" disabled={isLoading} onClick={() => (setDraft(draftOf(row)), setError(null))}>
                Cancel
              </Button>
              <Button disabled={isLoading || (changesSaved(row, draft) && !open)} onClick={trySave}>
                <Target className="size-4" aria-hidden />
                Save targets
              </Button>
            </div>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {confirm.dialog}
    </Card>
  );
}

/**
 * CW & Homework > Target (2026-12-08): the teacher writes the targets of each subject they teach; a class teacher also reads the targets of
 * the other subjects of their class.
 */
export function MyTargets({ canWrite }: { canWrite: boolean }) {
  const res = useGetTargetsQuery(undefined, { refetchOnMountOrArgChange: true });
  const rows = res.data?.data.rows;
  if (res.error && !rows) return <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the targets."}</Card>;
  if (!rows) return <Skeleton className="h-48 rounded-2xl" />;
  const mine = rows.filter((r) => r.mine);
  const others = rows.filter((r) => !r.mine);
  const classes = [...new Map(others.map((r) => [classKey(r), r.classLabel])).entries()];
  if (rows.length === 0) return <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No subject is given to you yet</Card>;
  return (
    <div className="space-y-5">
      {mine.length > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {mine.map((r) => (
            <TargetCard key={`${classKey(r)}:${r.subjectId}`} row={r} canWrite={canWrite} />
          ))}
        </div>
      )}
      {classes.map(([key, label]) => (
        <section key={key} aria-label={`Targets of ${label}`} className="space-y-2">
          <h2 className="text-section-heading">{`My class: ${label}`}</h2>
          <Card className="divide-y divide-border">
            {others
              .filter((r) => classKey(r) === key)
              .map((r) => (
                <TargetRow key={r.subjectId} row={r} showClass={false} />
              ))}
          </Card>
        </section>
      ))}
    </div>
  );
}
