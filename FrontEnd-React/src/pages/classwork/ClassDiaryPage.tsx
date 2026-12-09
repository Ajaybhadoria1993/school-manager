import { useState } from "react";
import { useSearchParams } from "react-router";
import { BookOpenText, CalendarOff, NotebookPen } from "lucide-react";
import { DayDiaryTable } from "../../components/classwork/DayDiaryTable";
import { DiaryWriteDialog } from "../../components/classwork/DiaryPanel";
import { DiaryText } from "../../components/classwork/DiaryText";
import { MyTargets } from "../../components/classwork/MyTargets";
import { MyTopics } from "../../components/classwork/MyTopics";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { DayStepper } from "../../components/ui/DayStepper";
import { Field } from "../../components/ui/Field";
import { PageTabs } from "../../components/ui/PageTabs";
import { useResultModal } from "../../components/ui/ResultModal";
import { Skeleton } from "../../components/ui/Skeleton";
import { useAuth } from "../../hooks/useAuth";
import { useCan } from "../../hooks/useCan";
import { useYearView } from "../../hooks/useYearView";
import { useGetDayDiaryQuery } from "../../redux/api/classroomApi";
import type { DayDiaryItem } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { classKey, joinedTimes, subjectKey } from "../../utils/teachingProgress";
import { todayInIndia } from "../../utils/students";
import { DiaryStamp } from "../../components/classwork/DiaryStamp";

const label = "text-xs font-semibold uppercase tracking-wide text-foreground-muted";

/** One subject of mine on the day: when it is, what I wrote, and Write. */
function MineCard({ item, onWrite }: { item: DayDiaryItem; onWrite?: () => void }) {
  const name = `${item.classLabel}, ${item.subjectName}`;
  return (
    <article aria-label={name} className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-bold text-foreground">
            <BookOpenText className="size-4 shrink-0 text-primary" aria-hidden />
            {name}
          </h3>
          {item.times.length > 0 && <p className="mt-0.5 text-xs text-foreground-muted">{joinedTimes(item.times).map((t) => `${t.start} to ${t.end}`).join(", ")}</p>}
        </div>
        {onWrite && (
          <Button variant={item.entry ? "outline" : "primary"} size="sm" aria-label={`${item.entry ? "Change" : "Write"} ${item.classLabel} ${item.subjectName}`} onClick={onWrite}>
            <NotebookPen className="size-4" aria-hidden />
            {item.entry ? "Change" : "Write"}
          </Button>
        )}
      </div>
      {item.entry ? (
        <dl className="grid gap-3 text-sm text-foreground sm:grid-cols-2">
          <div>
            <dt className={label}>Class work</dt>
            <dd>
              <DiaryText item={item} part="work" />
            </dd>
          </div>
          <div>
            <dt className={label}>Homework</dt>
            <dd>
              <DiaryText item={item} part="homework" />
            </dd>
          </div>
        </dl>
      ) : (
        <p>
          <Badge tone={item.due ? "warning" : "neutral"}>Not written yet</Badge>
        </p>
      )}
      <DiaryStamp item={item} />
    </article>
  );
}

/**
 * CW & Homework (`/class-diary`, docs/teaching-progress.md): a teacher's day in one place. **My subjects**: every class and subject they
 * teach, the day's periods first, with **Write** (class work and homework: the class's diary). A class teacher or helper also has **My
 * class**: every subject of their class, who takes it and what was written. The day and the tab are kept in the address. One who holds a class
 * and teaches no subject of their own (a helper teacher) opens on My class.
 */
export default function ClassDiaryPage() {
  const holds = !!useAuth().user?.holdsClass;
  const may = useCan()("classwork.manage");
  // A year that is over is only read.
  const { viewing } = useYearView();
  const [params, setParams] = useSearchParams();
  const today = todayInIndia();
  const asked = params.get("date");
  const date = asked && asked <= today ? asked : today;
  const chosen = params.get("view");
  const topics = chosen === "topics";
  const targets = chosen === "targets";
  const mine = useGetDayDiaryQuery({ view: "mine", date }, { skip: topics || targets || (holds && chosen === "class"), refetchOnMountOrArgChange: true });
  const noSubjects = mine.currentData?.data.items.length === 0;
  const view = topics ? ("topics" as const) : targets ? ("targets" as const) : holds && (chosen === "class" || (chosen !== "mine" && noSubjects)) ? ("class" as const) : ("mine" as const);
  const ofMyClass = useGetDayDiaryQuery({ view: "class", date }, { skip: view !== "class", refetchOnMountOrArgChange: true });
  const res = view === "class" ? ofMyClass : mine;
  const data = res.currentData?.data;
  const [writing, setWriting] = useState<DayDiaryItem | null>(null);
  const result = useResultModal();

  /** The address with one thing changed; today and the first tab are left out of it (the first tab stays in it when it would not open by itself). */
  function change(next: { date?: string; view?: string }) {
    const day = next.date ?? date;
    const tab = next.view ?? view;
    setParams({ ...(tab !== "mine" || (holds && noSubjects) ? { view: tab } : {}), ...(day === today ? {} : { date: day }) }, { replace: true });
  }

  const write = (item: DayDiaryItem) => (may && item.canWrite && !item.locked ?() => setWriting(item) : undefined);
  const due = data?.items.filter((i) => i.due) ?? [];
  const other = data?.items.filter((i) => !i.due) ?? [];
  const ofClass = data?.items.filter((i) => i.due || i.entry) ?? [];
  const classes = [...new Map(ofClass.map((i) => [classKey(i), i.classLabel])).entries()];
  const nothing = (words: string) => <Card className="px-5 py-10 text-center text-sm text-foreground-muted">{words}</Card>;

  return (
    <div className="space-y-5">
      <StudentFormHeader title="CW & Homework" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <PageTabs
        label="Class work views"
        tabs={[{ id: "mine", label: "My subjects" }, ...(holds ? [{ id: "class", label: "My class" }] : []), { id: "topics", label: "Topics" }, { id: "targets", label: "Target" }]}
        value={view}
        onChange={(id) => change({ view: id })}
      />
      {/* Topics are of the whole year: no day to choose. */}
      {view === "topics" ? (
        <MyTopics canWrite={may && !viewing} />
      ) : view === "targets" ? (
        // Before which exam each chapter is finished: of the whole year too.
        <MyTargets canWrite={may && !viewing} />
      ) : (
        <>
          <div role="search" aria-label="Choose the day" className="flex flex-wrap items-center justify-between gap-3">
            <Field id="class-diary-day" label="Date" quiet hideLabel className="w-full sm:w-auto">
              <DayStepper id="class-diary-day" label="Date" value={date} onChange={(d) => change({ date: d })} max={today} jump={{ label: "Today", value: today }} />
            </Field>
            {view === "mine" && due.length > 0 && <p className="text-sm font-semibold text-foreground">{`${due.filter((i) => i.entry).length} of ${due.length} written`}</p>}
          </div>

          {!data ? (
            res.isFetching ? (
              <Skeleton className="h-48 rounded-2xl" />
            ) : (
              <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the class work."}</Card>
            )
          ) : (
            <>
              {data.holiday && (
                <Card className="flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground-muted">
                  <CalendarOff className="size-5" aria-hidden />
                  {`Holiday: ${data.holiday}`}
                </Card>
              )}
              {view === "mine" ? (
                data.items.length === 0 ? (
                  nothing("No subject is given to you yet")
                ) : (
                  <>
                    {due.length > 0 && (
                      <div className="grid gap-3 lg:grid-cols-2">
                        {due.map((i) => (
                          <MineCard key={subjectKey(i)} item={i} onWrite={write(i)} />
                        ))}
                      </div>
                    )}
                    {other.length > 0 && (
                      <section aria-label="Not on this day's timetable" className="space-y-3">
                        <h2 className="text-section-heading">Not on this day&apos;s timetable</h2>
                        <div className="grid gap-3 lg:grid-cols-2">
                          {other.map((i) => (
                            <MineCard key={subjectKey(i)} item={i} onWrite={write(i)} />
                          ))}
                        </div>
                      </section>
                    )}
                  </>
                )
              ) : classes.length === 0 ? (
                nothing(data.items.length === 0 ? "No subject is given to your class yet" : "No class work for this day")
              ) : (
                classes.map(([key, name]) => (
                  <section key={key} aria-label={`Class work of ${name}`} className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
                    <h2 className="px-4 py-3 text-section-heading">{name}</h2>
                    <DayDiaryTable label={name} by="teacher" items={ofClass.filter((i) => classKey(i) === key).map((i) => ({ ...i, canWrite: may && i.canWrite }))} onWrite={setWriting} />
                  </section>
                ))
              )}
            </>
          )}

        </>
      )}

      {writing && (
        <DiaryWriteDialog
          day={{ label: writing.classLabel, date }}
          subject={writing}
          classId={writing.classId}
          sectionId={writing.sectionId}
          onClose={() => setWriting(null)}
          onSaved={() => {
            setWriting(null);
            result.done("Diary saved", `${writing.subjectName} of ${writing.classLabel}: the parents of the class see it now.`);
          }}
        />
      )}
      {result.modal}
    </div>
  );
}
