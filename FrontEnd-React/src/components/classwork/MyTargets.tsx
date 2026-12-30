import { useState } from "react";
import { Pencil, Plus, Target, Trash2 } from "lucide-react";
import { useGetTargetsQuery, useSaveTargetsMutation } from "../../redux/api/classroomApi";
import type { SubjectTargets, TargetLine } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { classKey } from "../../utils/teachingProgress";
import { listWith, listWithout, targetText, syllabusText, type TargetInput } from "../../utils/targets";
import { ConfirmModal } from "../classes/ConfirmModal";
import { TargetRow, TargetWords } from "../progress/ClassTargets";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { TargetDialog } from "./TargetDialog";

const MAX_TARGETS = 24;

/** One subject the teacher teaches: its targets, each with Edit and Remove, and Add target. Every change is saved on its own. */
function TargetCard({ row, canWrite }: { row: SubjectTargets; canWrite: boolean }) {
  const [save] = useSaveTargetsMutation();
  const [writing, setWriting] = useState<{ line?: TargetLine } | null>(null);
  const [removing, setRemoving] = useState<TargetLine | null>(null);
  const title = `${row.classLabel}, ${row.subjectName}`;
  const send = (lines: TargetInput[]) => save({ classId: row.classId, sectionId: row.sectionId, subjectId: row.subjectId, lines }).unwrap();
  const syllabus = syllabusText(row);

  return (
    <Card role="region" aria-label={`Targets of ${title}`} className="flex min-w-0 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-bold text-foreground">{title}</h3>
          {syllabus && <p className="text-sm text-foreground-muted">{syllabus}</p>}
        </div>
        {canWrite && row.lines.length < MAX_TARGETS && (
          <Button variant="outline" size="sm" onClick={() => setWriting({})}>
            <Plus className="size-4" aria-hidden />
            Add target
          </Button>
        )}
      </div>

      {row.lines.length === 0 ? (
        <p className="text-sm text-foreground-muted">No target yet</p>
      ) : (
        <ul className="space-y-2">
          {row.lines.map((l) => (
            <li key={l.id} aria-label={targetText(l)} className="flex items-start gap-2.5 rounded-xl border border-border p-3">
              <Target className="mt-0.5 size-4 shrink-0 text-primary-deep" aria-hidden />
              <div className="min-w-0 flex-1">
                <TargetWords line={l} />
              </div>
              {canWrite && (
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="sm" className="h-8 px-2" aria-label={`Edit ${targetText(l)}`} title="Edit" onClick={() => setWriting({ line: l })}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  <Button variant="ghost" size="sm" className="h-8 px-2 text-danger" aria-label={`Remove ${targetText(l)}`} title="Remove" onClick={() => setRemoving(l)}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {writing && <TargetDialog subject={title} syllabus={row.syllabus} total={row.topicsTotal} line={writing.line} onSave={(input) => send(listWith(row.lines, input))} onClose={() => setWriting(null)} />}
      {removing && (
        <ConfirmModal title="Remove this target?" confirmLabel="Remove" tick="Yes, remove this target" onConfirm={() => send(listWithout(row.lines, removing.id))} onClose={() => setRemoving(null)}>
          <p className="text-sm text-foreground-muted">Are you sure you want to remove it?</p>
          <div className="rounded-xl border border-border p-3">
            <p className="mb-1 text-sm font-bold text-foreground">{title}</p>
            <TargetWords line={removing} />
          </div>
        </ConfirmModal>
      )}
    </Card>
  );
}

/**
 * Syllabus & Target > Target (2026-12-08): the teacher writes the targets of each subject they teach; a class teacher also reads the targets of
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
                <TargetRow key={r.subjectId} row={r} />
              ))}
          </Card>
        </section>
      ))}
    </div>
  );
}
