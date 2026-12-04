import { useSearchParams } from "react-router";
import { ExamResults } from "../../components/exams/ExamResults";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Card } from "../../components/ui/Card";
import { Field } from "../../components/ui/Field";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { useGetExamsQuery } from "../../redux/api/examsApi";
import { getApiError } from "../../utils/apiErrors";
import { examDays } from "../../utils/exams";

/**
 * Result (`/school/results`; 2026-12-04, user: "Result tab ko sidebar mein Exam ke niche rakho"; it was a tab of Exam for a few hours): the exam is
 * chosen on the line with the class (the first that has papers opens, kept in the address), then how each class did and, for one class, its children.
 */
export default function ResultsPage() {
  const [params, setParams] = useSearchParams();
  const res = useGetExamsQuery();
  const items = res.data?.data.items;
  const chosen = items?.find((e) => e.id === params.get("exam")) ?? items?.find((e) => e.paperCount > 0) ?? items?.[0];

  const chooseExam = (id: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("exam", id);
      next.delete("class");
      next.delete("section");
      return next;
    });

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Result" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {res.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !items ? (
        <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the exams."}</Card>
      ) : !chosen ? (
        <Card className="px-5 py-14 text-center text-sm font-semibold text-foreground-muted">The school has not scheduled an exam yet</Card>
      ) : (
        <ExamResults
          key={chosen.id}
          examId={chosen.id}
          examPicker={
            <Field id="result-exam" label="Exam" quiet className="w-full sm:w-80">
              <Select id="result-exam" value={chosen.id} onChange={chooseExam} options={items.map((e) => ({ value: e.id, label: `${e.name} · ${examDays(e.startDate, e.endDate)}` }))} />
            </Field>
          }
        />
      )}
    </div>
  );
}
