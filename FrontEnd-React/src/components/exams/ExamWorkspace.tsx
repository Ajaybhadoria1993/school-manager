import { useState } from "react";
import { useSearchParams } from "react-router";
import { CopyPlus } from "lucide-react";
import { useGetExamQuery } from "../../redux/api/examsApi";
import type { Exam, ExamDetail } from "../../types";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { getApiError } from "../../utils/apiErrors";
import { classesOfExam, examDays } from "../../utils/exams";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { SearchSelect } from "../ui/SearchSelect";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { ClassExamTable } from "./ClassExamTable";
import { ExamRoomsPanel } from "./ExamRoomsPanel";
import { ExamStudents } from "./ExamStudents";
import { PapersDialog } from "./PapersDialog";

export type WorkspaceTab = "timetable" | "students" | "rooms";
const classesOf = classesOfExam;

/**
 * The tabs of one exam on the Exam page (2026-11-27): **Exam Time Table** (a class at the top, its days in a table where a click puts a subject),
 * **Students** (each child's name, father's name, roll number and room; roll numbers given here) and **Rooms** (which run of roll numbers sits in
 * which room). The exam is chosen once for all three (the one that is on, else the next, from the list already read) and kept in the address with
 * the class; only the chosen exam is read.
 */
export function ExamWorkspace({ items, tab }: { items: Exam[]; tab: WorkspaceTab }) {
  const [params, setParams] = useSearchParams();
  // The list comes in the server's order: the exam that is on first, then the next ones, then the ones that are over.
  const chosen = items.find((e) => e.id === params.get("exam")) ?? items[0];
  const res = useGetExamQuery(chosen?.id ?? "", { skip: !chosen });
  const exam = res.currentData?.data;

  if (!chosen) {
    return <Card className="px-5 py-14 text-center text-sm font-semibold text-foreground-muted">Schedule an exam first: its timetable is made here</Card>;
  }

  const chooseExam = (id: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("exam", id);
      next.delete("class");
      next.delete("section");
      return next;
    });

  const examPicker = (
    <Field id="timetable-exam" label="Exam" quiet className="w-full sm:w-96">
      <Select id="timetable-exam" value={chosen.id} onChange={chooseExam} options={items.map((e) => ({ value: e.id, label: `${e.name} · ${examDays(e.startDate, e.endDate)}` }))} />
    </Field>
  );
  // Each tab keeps the exam on one line with its own filters (2026-12-04); while there is no tab to show, it is by itself.
  const inFilterRow = !!exam && classesOf(exam).length > 0;

  return (
    <div className="space-y-4">
      {!inFilterRow && examPicker}

      {res.isFetching && !exam ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !exam ? (
        <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the exam."}</Card>
      ) : classesOf(exam).length === 0 ? (
        <Card className="px-5 py-14 text-center text-sm font-semibold text-foreground-muted">This exam has no class: change whom it is for</Card>
      ) : tab === "students" ? (
        <ExamStudents exam={exam} examPicker={examPicker} />
      ) : tab === "rooms" ? (
        <ExamRoomsPanel exam={exam} examPicker={examPicker} />
      ) : (
        <TimetableBody exam={exam} examPicker={examPicker} />
      )}
    </div>
  );
}

/**
 * Exam Time Table (2026-11-26, redone 2026-11-27 after the user's screenshot: "upar class rahegi, wahan se select karunga class, fir niche table form
 * mein time table, fir click karke wahan subject dun"; 2026-12-04: "search bar filter, dropdown mein saari classes"): the class is chosen in a
 * dropdown that can be searched (the ones with no timetable say so), its days in a date sheet, and Same for several classes for one timetable of
 * many classes at once.
 */
function TimetableBody({ exam, examPicker }: { exam: ExamDetail; examPicker: React.ReactNode }) {
  const [params, setParams] = useSearchParams();
  const readOnly = useReadOnlyYear();
  const toast = useToast();
  const [several, setSeveral] = useState(false);
  const classes = classesOf(exam);
  const klass = classes.find((c) => c.id === params.get("class")) ?? classes[0];
  const made = new Set(exam.papers.flatMap((p) => p.classIds));
  const done = classes.filter((c) => made.has(c.id)).length;
  const chooseClass = (id: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("class", id);
      return next;
    });

  return (
    <>
      <div data-filters className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {examPicker}
        <Field id="timetable-class" label="Class" quiet className="w-full sm:w-64">
          <SearchSelect
            id="timetable-class"
            value={klass.id}
            onChange={chooseClass}
            options={classes.map((c) => ({ value: c.id, label: made.has(c.id) ? c.name : `${c.name} · no timetable` }))}
          />
        </Field>
        <p className="pb-2.5 text-sm text-foreground-muted">{`${done} of ${classes.length} ${classes.length === 1 ? "class has" : "classes have"} a timetable`}</p>
        {!readOnly && classes.length > 1 && (
          <Button variant="secondary" size="sm" className="mb-1 ml-auto" onClick={() => setSeveral(true)}>
            <CopyPlus className="size-4" aria-hidden />
            Same for several classes
          </Button>
        )}
      </div>
      <ClassExamTable key={`${exam.id}:${klass.id}`} exam={exam} klass={klass} />
      {several && (
        <PapersDialog
          exam={exam}
          onClose={() => setSeveral(false)}
          onDone={(_title, message) => {
            setSeveral(false);
            toast.push("success", message);
          }}
        />
      )}
    </>
  );
}
