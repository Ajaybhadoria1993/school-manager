import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { ClassTestsBoard } from "../../components/classwork/ClassTestsBoard";
import { TeacherClassSheet } from "../../components/exams/TeacherClassSheet";
import { TeacherResults } from "../../components/exams/TeacherResults";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Card } from "../../components/ui/Card";
import { Field } from "../../components/ui/Field";
import { ChipPicker } from "../../components/ui/ChipPicker";
import { PageTabs } from "../../components/ui/PageTabs";
import { Skeleton } from "../../components/ui/Skeleton";
import { useGetTeacherExamsQuery, useGetTeacherResultsQuery } from "../../redux/api/examsApi";
import { getApiError } from "../../utils/apiErrors";

/**
 * A teacher's Result (`/my-results`; 2026-12-04, the row of the menu under Exams): the exam on the line with the marksheet (the first that has papers
 * opens, kept in the address), then the marksheets of the subjects they teach.
 */
export default function MyResultPage() {
  const [params, setParams] = useSearchParams();
  const res = useGetTeacherExamsQuery(undefined, { refetchOnMountOrArgChange: true });
  const items = res.data?.data.items;
  const chosen = items?.find((e) => e.id === params.get("exam")) ?? items?.find((e) => e.paperCount > 0) ?? items?.[0];

  // A marksheet belongs to its exam: another exam opens its own.
  const chooseExam = (id: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("exam", id);
        next.delete("sheet");
        return next;
      },
      { replace: true }
    );

  const view = params.get("view") === "tests" ? "tests" : "exams";
  const chooseView = (next: "exams" | "tests") =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === "tests") p.set("view", "tests");
        else p.delete("view");
        return p;
      },
      { replace: true }
    );

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Result" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <PageTabs label="Result" tabs={[{ id: "exams", label: "Exam results" }, { id: "tests", label: "Class tests" }]} value={view} onChange={chooseView} />
      {view === "tests" ? (
        <ClassTestsBoard />
      ) : res.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !items ? (
        <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the exams."}</Card>
      ) : !chosen ? (
        <Card className="px-5 py-14 text-center text-sm font-semibold text-foreground-muted">The school has not scheduled an exam yet</Card>
      ) : (
        <ExamResult
          key={chosen.id}
          examId={chosen.id}
          examPicker={
            <Field id="result-exam" label="Exam" quiet>
              <ChipPicker label="Exam" value={chosen.id} onChange={chooseExam} options={items.map((e) => ({ value: e.id, label: e.name }))} />
            </Field>
          }
        />
      )}
    </div>
  );
}

type Tab = "subjects" | "class";

/** One exam's Result: the marksheets of the subjects they teach and, for a class teacher, a My class tab with the whole class's marksheet. */
function ExamResult({ examId, examPicker }: { examId: string; examPicker: ReactNode }) {
  const [params, setParams] = useSearchParams();
  // The same read the subjects' marksheets make: asked once.
  const mine = useGetTeacherResultsQuery(examId, { refetchOnMountOrArgChange: true });
  const holds = (mine.currentData?.data.heldClasses ?? 0) > 0;
  const noSubjects = mine.currentData?.data.sheets.length === 0;
  const asked = params.get("tab");
  const tab: Tab = holds && (asked === "class" || (noSubjects && asked !== "subjects")) ? "class" : "subjects";
  const keep = (id: Tab) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", id);
        return next;
      },
      { replace: true }
    );

  return (
    <div className="space-y-4">
      {holds && <PageTabs label="Result views" tabs={[{ id: "subjects", label: "My subjects" }, { id: "class", label: "My class" }]} value={tab} onChange={keep} />}
      {tab === "class" ? <TeacherClassSheet examId={examId} examPicker={examPicker} /> : <TeacherResults examId={examId} examPicker={examPicker} />}
    </div>
  );
}
