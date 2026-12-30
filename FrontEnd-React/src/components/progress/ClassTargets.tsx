import { useState } from "react";
import { CalendarDays, Target, UserRound } from "lucide-react";
import { useGetTargetsQuery } from "../../redux/api/classroomApi";
import type { SubjectTargets, TargetLine } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { shortDay } from "../../utils/calendar";
import { classKey, subjectKey } from "../../utils/teachingProgress";
import { chapterNames, chaptersText, targetText, syllabusText, WHEN_LABEL } from "../../utils/targets";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { PickCards } from "../ui/PickCards";
import { Skeleton } from "../ui/Skeleton";

/** A target in words: its chapters and date, when, and under it the names of the chapters that have one. */
export function TargetWords({ line }: { line: TargetLine }) {
  const names = chapterNames(line);
  return (
    <div className="min-w-0 text-sm">
      <p>
        <span className="font-semibold text-foreground">{targetText(line)}</span>
        <span className="text-foreground-muted">{` · ${WHEN_LABEL[line.when]}`}</span>
      </p>
      {names.length > 0 && <p className="break-words text-foreground-muted">{names.join(", ")}</p>}
    </div>
  );
}

/** One subject's targets, for its class teacher to read: the subject and its teacher, the chapters done, and each target in one line. */
export function TargetRow({ row }: { row: SubjectTargets }) {
  const syllabus = syllabusText(row);
  return (
    <div role="group" aria-label={`${row.classLabel} ${row.subjectName}`} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-[12rem] flex-1">
        <p className="font-bold text-foreground">{row.subjectName}</p>
        <p className="text-sm text-foreground-muted">{[row.teacherName ?? "No teacher", syllabus].filter(Boolean).join(" · ")}</p>
      </div>
      {row.lines.length === 0 ? (
        <p className="text-sm text-foreground-muted">No target yet</p>
      ) : (
        <ul aria-label={`Targets of ${row.subjectName}`} className="min-w-0 max-w-full space-y-1.5 sm:max-w-md">
          {row.lines.map((l) => (
            <li key={l.id} className="flex items-start gap-1.5">
              <Target className="mt-0.5 size-3.5 shrink-0 text-primary-deep" aria-hidden />
              <TargetWords line={l} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const plural = (n: number) => (n === 0 ? "No target" : n === 1 ? "1 target" : `${n} targets`);
const NAMES_SHOWN = 6;

/** One target on a subject's card: which chapters, their names one under the other, by which date and when. */
function TargetBox({ line }: { line: TargetLine }) {
  const [all, setAll] = useState(false);
  const names = chapterNames(line);
  const shown = all ? names : names.slice(0, NAMES_SHOWN);
  return (
    <li className="space-y-2 rounded-xl border border-border bg-surface-muted/60 p-3">
      <p className="flex items-center gap-2 font-bold text-foreground">
        <Target className="size-4 shrink-0 text-primary-deep" aria-hidden />
        {chaptersText(line)}
      </p>
      {names.length > 0 && (
        <ul aria-label="Chapter names" className="space-y-0.5 pl-6 text-sm text-foreground-secondary">
          {shown.map((name) => (
            <li key={name} className="wrap-anywhere">
              {name}
            </li>
          ))}
        </ul>
      )}
      {names.length > NAMES_SHOWN && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="ml-6 cursor-pointer text-sm font-semibold text-primary hover:underline">
          {all ? "Show less" : `Show all ${names.length} names`}
        </button>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-6">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <CalendarDays className="size-4 shrink-0 text-foreground-muted" aria-hidden />
          {`By ${shortDay(line.by)}`}
        </span>
        <Badge tone="primary">{WHEN_LABEL[line.when]}</Badge>
      </div>
    </li>
  );
}

/** A subject that has targets: its class, its teacher, who wrote them when that is somebody else, and every target. */
function SubjectCard({ row }: { row: SubjectTargets }) {
  const syllabus = syllabusText(row);
  const writer = row.setBy && row.setBy.name !== row.teacherName ? row.setBy.name : null;
  return (
    <Card role="group" aria-label={`${row.classLabel} ${row.subjectName}`} className="flex min-w-0 flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="wrap-anywhere text-base font-bold text-foreground">{row.subjectName}</h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-foreground-secondary">
            <UserRound className="size-4 shrink-0 text-foreground-muted" aria-hidden />
            <span className="min-w-0 wrap-anywhere">{row.teacherName ?? "No teacher"}</span>
          </p>
          {writer && <p className="text-xs text-foreground-muted">{`Target set by ${writer}`}</p>}
          {syllabus && <p className="text-xs text-foreground-muted">{syllabus}</p>}
        </div>
        <Badge tone="info" className="shrink-0">
          {row.classLabel}
        </Badge>
      </div>
      <ul aria-label={`Targets of ${row.subjectName}`} className="space-y-2">
        {row.lines.map((l) => (
          <TargetBox key={l.id} line={l} />
        ))}
      </ul>
    </Card>
  );
}

/**
 * Teacher Daily Report > Targets (2026-12-08): every subject's targets, written by its teacher. The classes are cards on top, each with how
 * many targets it has (2026-12-30, the owner: no dropdown); under them a card for each subject that has a target, and then, in one short
 * list, the subjects that have none. One read for the whole school: choosing a class reads nothing.
 */
export function ClassTargets({ ofClass, onChange }: { ofClass: string; onChange: (patch: Record<string, string>) => void }) {
  const res = useGetTargetsQuery(undefined, { refetchOnMountOrArgChange: true });
  const data = res.data?.data;

  if (res.error && !data) return <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the targets."}</Card>;
  if (!data) return <Skeleton className="h-48 rounded-2xl" />;
  if (data.rows.length === 0) return <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No subject is given to any class yet</Card>;

  const targetsIn = (rows: SubjectTargets[]) => plural(rows.reduce((sum, r) => sum + r.lines.length, 0));
  // A class of an old address that the school does not have any more shows every class.
  const chosen = data.classes.some((c) => classKey(c) === ofClass) ? ofClass : "";
  const rows = chosen ? data.rows.filter((r) => classKey(r) === chosen) : data.rows;
  const withTargets = rows.filter((r) => r.lines.length > 0);
  const without = data.classes.map((c) => ({ key: classKey(c), label: c.label, rows: rows.filter((r) => r.lines.length === 0 && classKey(r) === classKey(c)) })).filter((c) => c.rows.length > 0);

  return (
    <div className="space-y-5">
      <PickCards
        label="Class"
        value={chosen}
        onChange={(key) => onChange({ class: key })}
        cards={[
          { value: "", label: "All classes", hint: targetsIn(data.rows) },
          ...data.classes.map((c) => ({ value: classKey(c), label: c.label, hint: targetsIn(data.rows.filter((r) => classKey(r) === classKey(c))) })),
        ]}
      />
      {rows.length === 0 && <Card className="px-5 py-10 text-center text-sm text-foreground-muted">No subject is given to this class yet</Card>}
      {withTargets.length > 0 && (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {withTargets.map((r) => (
            <SubjectCard key={subjectKey(r)} row={r} />
          ))}
        </div>
      )}
      {without.length > 0 && (
        <section aria-label="No target yet" className="space-y-2">
          <h2 className="text-section-heading">No target yet</h2>
          <Card className="divide-y divide-border">
            {without.map((c) => (
              <div key={c.key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
                <p className="shrink-0 font-bold text-foreground sm:w-32 sm:py-1">{c.label}</p>
                <ul aria-label={`${c.label}: no target yet`} className="flex min-w-0 flex-wrap gap-2">
                  {c.rows.map((r) => (
                    <li key={r.subjectId} className="min-w-0 rounded-lg border border-border bg-surface-muted/60 px-2.5 py-1 text-sm wrap-anywhere">
                      <span className="font-semibold text-foreground">{r.subjectName}</span>
                      <span className="text-foreground-muted">{` · ${r.teacherName ?? "No teacher"}`}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
