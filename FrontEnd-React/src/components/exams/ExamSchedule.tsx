import { useRef, useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight, ClipboardList, Plus } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useGetExamQuery, useGetExamsQuery } from "../../redux/api/examsApi";
import type { Exam, ExamDetail } from "../../types";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { getApiError } from "../../utils/apiErrors";
import { classesOfExam, examDays } from "../../utils/exams";
import { StudentFormHeader } from "../students/StudentFormHeader";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { SearchSelect } from "../ui/SearchSelect";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { ClassExamTable, type ClassExamHandle } from "./ClassExamTable";

const outlineLink =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground shadow-sm transition-all duration-150 hover:border-primary/30 hover:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";

/**
 * Timetable > Exam timetable for whoever may run the exams (2026-12-09, the owner's "Exam Management" reference; the Exam page's Exam Time Table tab is
 * gone). Kept low on purpose ("page ki height bdh rahi h"): the tabs, then the exam and the class on one line at the left, then the class's date sheet:
 * a row for every day of the exam where a click puts a subject, its time and marks (and the day can be changed, from the exam's first day to its last).
 * **Add another subject** (at the right of the line) opens a row for the next day below the last paper. **Instructions** is what every date sheet says under its table.
 * Only the chosen exam is read. **Schedule exam** at the top opens the Exam page with its window already open (2026-12-31, the owner; it was Go to
 * Exams). A year that is over is only looked at, so there the button stays Go to Exams.
 */
export function ExamSchedule() {
  const readOnly = useReadOnlyYear();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const list = useGetExamsQuery();
  const items = list.data?.data.items;
  const chosen = items?.find((e) => e.id === params.get("exam")) ?? items?.[0];
  const res = useGetExamQuery(chosen?.id ?? "", { skip: !chosen });
  const exam = res.currentData?.data;

  const keep = (name: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(name, value);
        if (name === "exam") next.delete("class");
        return next;
      },
      { replace: true }
    );

  return (
    <div className="space-y-4">
      <StudentFormHeader
        title="Exam timetable"
        crumbs={[{ label: "Dashboard", to: "/dashboard" }]}
        actions={
          readOnly ? (
            <Link to="/school/exams" className={outlineLink}>
              <ClipboardList className="size-4" aria-hidden />
              Go to Exams
            </Link>
          ) : (
            <Button onClick={() => navigate("/school/exams?schedule=1")}>
              <CalendarPlus className="size-4" aria-hidden />
              Schedule exam
            </Button>
          )
        }
      />
      {list.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" aria-busy="true" />
      ) : !items ? (
        <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(list.error)?.message ?? "Could not load the exams."}</Card>
      ) : !chosen ? (
        <Card className="px-5 py-14 text-center text-sm font-semibold text-foreground-muted">Schedule an exam first: its timetable is made here</Card>
      ) : (
        <>
          {res.isFetching && !exam ? (
            <>
              <ExamPicker items={items} value={chosen.id} onChange={(id) => keep("exam", id)} />
              <Skeleton className="h-64 rounded-2xl" aria-busy="true" />
            </>
          ) : !exam ? (
            <>
              <ExamPicker items={items} value={chosen.id} onChange={(id) => keep("exam", id)} />
              <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the exam."}</Card>
            </>
          ) : (
            <ExamBoard
              key={exam.id}
              exam={exam}
              picker={<ExamPicker items={items} value={chosen.id} onChange={(id) => keep("exam", id)} />}
              classId={params.get("class")}
              onClass={(id) => keep("class", id)}
            />
          )}
        </>
      )}
    </div>
  );
}

/** The arrows at the sides of the class box: the class before and the class after, in the school's order (2026-12-09, the user). */
function ClassArrow({ direction, disabled, onClick }: { direction: "previous" | "next"; disabled: boolean; onClick: () => void }) {
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={direction === "previous" ? "Previous class" : "Next class"}
      title={direction === "previous" ? "Previous class" : "Next class"}
      disabled={disabled}
      onClick={onClick}
      className="mb-0.5 inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border bg-surface text-foreground-muted transition-colors hover:border-primary/50 hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
}

/** The exams of the year, to choose from: which ones there are is read here. */
function ExamPicker({ items, value, onChange }: { items: Exam[]; value: string; onChange: (id: string) => void }) {
  return (
    <Field id="schedule-exam" label="Exam" quiet className="w-full sm:w-96 @5xl:w-80 @5xl:shrink-0">
      <Select id="schedule-exam" value={value} onChange={onChange} options={items.map((e) => ({ value: e.id, label: `${e.name} · ${examDays(e.startDate, e.endDate)}` }))} />
    </Field>
  );
}

/** The line with the exam and the class, and what the open tab shows. */
function ExamBoard({ exam, picker, classId, onClass }: { exam: ExamDetail; picker: React.ReactNode; classId: string | null; onClass: (id: string) => void }) {
  const readOnly = useReadOnlyYear();
  const sheet = useRef<ClassExamHandle>(null);
  const [full, setFull] = useState(false);
  const classes = classesOfExam(exam);
  const klass = classes.find((c) => c.id === classId) ?? classes[0];
  const made = new Set(exam.papers.flatMap((p) => p.classIds));

  return (
    <>
      {/* One line (2026-12-24, owner): from 64rem of room the exam, the class with its arrows and Add subject never wrap; a narrower page wraps as before. */}
      <div className="@container">
      <div data-filters className="flex flex-wrap items-end gap-x-4 gap-y-2 @5xl:flex-nowrap">
        {picker}
        {klass && (
          <div className="flex items-end gap-1.5">
            <ClassArrow direction="previous" disabled={classes.findIndex((c) => c.id === klass.id) <= 0} onClick={() => onClass(classes[classes.findIndex((c) => c.id === klass.id) - 1].id)} />
            <Field id="schedule-class" label="Class" quiet className="w-full sm:w-64 @5xl:w-56">
              <SearchSelect id="schedule-class" value={klass.id} onChange={onClass} options={classes.map((c) => ({ value: c.id, label: made.has(c.id) ? c.name : `${c.name} · no timetable` }))} />
            </Field>
            <ClassArrow direction="next" disabled={classes.findIndex((c) => c.id === klass.id) >= classes.length - 1} onClick={() => onClass(classes[classes.findIndex((c) => c.id === klass.id) + 1].id)} />
          </div>
        )}
        {klass && !readOnly && (
          <Button className="mb-0.5 ml-auto shrink-0 whitespace-nowrap" disabled={full} onClick={() => sheet.current?.addSubject()}>
            <Plus className="size-4" aria-hidden />
            {made.has(klass.id) ? "Add another subject" : "Add subject"}
          </Button>
        )}
      </div>
      </div>

      {!klass ? (
        <Card className="px-5 py-14 text-center text-sm font-semibold text-foreground-muted">This exam has no class: change whom it is for</Card>
      ) : (
        <ClassExamTable key={`${exam.id}:${klass.id}`} exam={exam} klass={klass} handle={sheet} onFull={setFull} />
      )}
    </>
  );
}
