import { Target } from "lucide-react";
import { useGetTargetsQuery } from "../../redux/api/classroomApi";
import type { SubjectTargets } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { classKey } from "../../utils/teachingProgress";
import { targetText, topicsText, WHEN_LABEL } from "../../utils/targets";
import { Card } from "../ui/Card";
import { FilterSelect } from "../ui/FilterBar";
import { Skeleton } from "../ui/Skeleton";

/** One subject's targets, to read: the subject and its teacher, the topics done, and each target in one line. */
export function TargetRow({ row, showClass }: { row: SubjectTargets; showClass: boolean }) {
  const topics = topicsText(row);
  return (
    <div role="group" aria-label={`${row.classLabel} ${row.subjectName}`} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-[12rem] flex-1">
        <p className="font-bold text-foreground">{showClass ? `${row.classLabel} · ${row.subjectName}` : row.subjectName}</p>
        <p className="text-sm text-foreground-muted">{[row.teacherName ?? "No teacher", topics].filter(Boolean).join(" · ")}</p>
      </div>
      {row.lines.length === 0 ? (
        <p className="text-sm text-foreground-muted">No target yet</p>
      ) : (
        <ul aria-label={`Targets of ${row.subjectName}`} className="space-y-1">
          {row.lines.map((l) => (
            <li key={l.id} className="flex items-center gap-1.5 text-sm">
              <Target className="size-3.5 shrink-0 text-primary-deep" aria-hidden />
              <span className="font-semibold text-foreground">{targetText(l)}</span>
              <span className="text-foreground-muted">{`· ${WHEN_LABEL[l.when]}`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Teacher Daily Report > Targets (2026-12-08): every subject's targets, written by its teacher; a Class filter. */
export function ClassTargets({ ofClass, onChange }: { ofClass: string; onChange: (patch: Record<string, string>) => void }) {
  const [classId, sectionId] = ofClass ? ofClass.split(":") : [];
  const res = useGetTargetsQuery(classId ? { classId, sectionId } : undefined, { refetchOnMountOrArgChange: true });
  const data = res.currentData?.data;

  if (res.error && !data) return <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the targets."}</Card>;
  if (!data) return <Skeleton className="h-48 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <div role="search" aria-label="Filters" className="w-full sm:w-44">
        <FilterSelect id="targets-class" name="Class" all="All classes" value={ofClass} options={data.classes.map((c) => ({ value: classKey(c), label: c.label }))} onChange={(v) => onChange({ class: v })} />
      </div>
      {data.rows.length === 0 ? (
        <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No subject is given to these classes yet</Card>
      ) : (
        <Card className="divide-y divide-border">
          {data.rows.map((r) => (
            <TargetRow key={`${classKey(r)}:${r.subjectId}`} row={r} showClass />
          ))}
        </Card>
      )}
    </div>
  );
}
