import { useSearchParams } from "react-router";
import { useGetExamQuery } from "../../redux/api/examsApi";
import type { Exam } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { classesOfExam, examDays } from "../../utils/exams";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { ExamRoomsPanel } from "./ExamRoomsPanel";
import { ExamStudents } from "./ExamStudents";

export type WorkspaceTab = "students" | "rooms";
const classesOf = classesOfExam;

/**
 * The tabs of one exam on the Exam page (2026-11-27): **Students** (each child's name, father's name, roll number and room; roll numbers given here)
 * and **Rooms** (which run of roll numbers sits in which room); the Exam Time Table tab went to Timetable > Exam timetable (2026-12-09). The exam is chosen once for both (the one that is on, else the next, from the list already read) and kept in the address with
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
      ) : (
        <ExamRoomsPanel exam={exam} examPicker={examPicker} />
      )}
    </div>
  );
}
