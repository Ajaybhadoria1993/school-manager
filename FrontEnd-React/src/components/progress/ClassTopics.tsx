import { Fragment, useState } from "react";
import { BookOpenCheck, ChevronDown, CircleDashed, FileQuestion } from "lucide-react";
import { useGetTeachingProgressQuery } from "../../redux/api/classroomApi";
import type { SubjectProgress } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { shortDay } from "../../utils/calendar";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";
import { classKey, subjectKey } from "../../utils/teachingProgress";
import { topicNow, topicWords } from "../../utils/topics";
import { StatTile } from "../dashboard/school/StatTile";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { FilterSelect } from "../ui/FilterBar";
import { Skeleton } from "../ui/Skeleton";
import { ChapterBar } from "./ChapterBar";

const TH = "px-4 py-2 text-left text-xs font-bold uppercase tracking-wide text-foreground-muted";

/** One subject's row; pressing the subject shows its topics under it. */
function SubjectRows({ row }: { row: SubjectProgress }) {
  const [open, setOpen] = useState(false);
  const total = row.chapters.length;
  const done = row.chapters.filter((c) => c.done).length;
  const name = `${row.classLabel} ${row.subjectName}`;
  return (
    <Fragment>
      <tr className="border-t border-border align-middle">
        <th scope="row" className="px-4 py-3 text-left">
          {total > 0 ? (
            <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-foreground hover:text-primary-deep">
              {row.subjectName}
              <ChevronDown aria-hidden className={cn("size-4 text-foreground-muted transition-transform", open && "rotate-180")} />
            </button>
          ) : (
            <span className="font-bold text-foreground">{row.subjectName}</span>
          )}
        </th>
        <td className="px-4 py-3 text-foreground-muted">{row.teacherName ?? "No teacher"}</td>
        <td className={cn("px-4 py-3", total === 0 ? "text-foreground-muted" : "font-semibold text-foreground")}>
          {topicWords(topicNow(row))}
          {row.late > 0 && <Badge tone="danger" className="ml-2">{`${row.late} late`}</Badge>}
        </td>
        <td className="px-4 py-3">{total > 0 && <ChapterBar done={done} total={total} words="done" />}</td>
        <td className={cn("whitespace-nowrap px-4 py-3 text-right text-xs font-bold", done === total ? "text-success" : "text-warning")}>{total > 0 && `${total - done} left`}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={5} className="bg-surface-muted/50 px-4 py-3">
            <ul aria-label={`Topics of ${name}`} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {row.chapters.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2">
                  <span className="min-w-0 text-sm font-semibold text-foreground">{`${c.number}. ${c.name}`}</span>
                  <Badge tone={c.done ? "success" : c.late ? "danger" : "neutral"} className="shrink-0">
                    {c.done ? (c.completedOn ? `Done ${shortDay(c.completedOn)}` : "Done") : c.late ? "Not done, late" : "Not done"}
                  </Badge>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

/**
 * Teacher Daily Report > Topics (2026-12-05): class by class, the topic going on in each subject, how many are done and how many are left.
 * One read; the filters (kept in the page's address) narrow it here.
 */
export function ClassTopics({ teacher, ofClass, onChange }: { teacher: string; ofClass: string; onChange: (patch: Record<string, string>) => void }) {
  const res = useGetTeachingProgressQuery(todayInIndia(), { refetchOnMountOrArgChange: true });
  const rows = res.data?.data.rows;
  if (!rows) {
    return res.isFetching ? <Skeleton className="h-64 rounded-2xl" /> : <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the topics."}</Card>;
  }

  const options = (key: (r: SubjectProgress) => string | null, label: (r: SubjectProgress) => string) => [...new Map(rows.flatMap((r) => (key(r) ? [[key(r)!, label(r)] as const] : []))).entries()].map(([value, text]) => ({ value, label: text }));
  const shown = rows.filter((r) => (!teacher || r.teacherId === teacher) && (!ofClass || classKey(r) === ofClass));
  const topics = shown.flatMap((r) => r.chapters);
  const done = topics.filter((c) => c.done).length;
  // The server sends them in the school's class order.
  const classes = [...new Map(shown.map((r) => [classKey(r), r.classLabel])).entries()];

  return (
    <div className="space-y-5">
      <div role="search" aria-label="Filters" className="flex flex-wrap items-center gap-2.5">
        <div className="w-full sm:w-48">
          <FilterSelect id="topics-teacher" name="Teacher" all="All teachers" value={teacher} options={options((r) => r.teacherId, (r) => r.teacherName ?? "").sort((a, b) => a.label.localeCompare(b.label))} onChange={(v) => onChange({ teacher: v })} />
        </div>
        <div className="w-full sm:w-44">
          <FilterSelect id="topics-class" name="Class" all="All classes" value={ofClass} options={options(classKey, (r) => r.classLabel)} onChange={(v) => onChange({ class: v })} />
        </div>
      </div>
      <section aria-label="About the topics" className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Topics done" value={done} icon={BookOpenCheck} tone="success" />
        <StatTile label="Topics left" value={topics.length - done} icon={CircleDashed} tone="warning" />
        <StatTile label="Subjects with no topics" value={shown.filter((r) => r.chapters.length === 0).length} icon={FileQuestion} tone="primary" />
      </section>
      {classes.length === 0 ? (
        <Card className="px-5 py-10 text-center text-sm text-foreground-muted">{rows.length === 0 ? "No subject is given to any class yet" : "Nothing matches these filters"}</Card>
      ) : (
        classes.map(([key, label]) => {
          const mine = shown.filter((r) => classKey(r) === key);
          const all = mine.flatMap((r) => r.chapters);
          return (
            <section key={key} aria-label={`Topics of ${label}`} className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <h2 className="text-section-heading">{label}</h2>
                {all.length > 0 && <p className="text-sm font-semibold text-foreground-muted">{`${all.filter((c) => c.done).length} of ${all.length} topics done`}</p>}
              </div>
              <div className="overflow-x-auto">
                <table aria-label={`Subjects of ${label}`} className="w-full min-w-[40rem] text-sm">
                  <thead className="bg-surface-muted">
                    <tr>
                      <th scope="col" className={cn(TH, "w-48")}>Subject</th>
                      <th scope="col" className={cn(TH, "w-44")}>Teacher</th>
                      <th scope="col" className={TH}>Topic now</th>
                      <th scope="col" className={cn(TH, "w-44")}>Done</th>
                      <th scope="col" className={cn(TH, "w-24 text-right")}>Left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mine.map((r) => (
                      <SubjectRows key={subjectKey(r)} row={r} />
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
