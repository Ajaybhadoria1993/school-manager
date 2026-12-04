import { useSearchParams } from "react-router";
import { TeacherResults } from "../../components/exams/TeacherResults";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { Card } from "../../components/ui/Card";
import { Field } from "../../components/ui/Field";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";
import { useGetTeacherExamsQuery } from "../../redux/api/examsApi";
import { getApiError } from "../../utils/apiErrors";
import { examDays } from "../../utils/exams";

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

  return (
    <div className="space-y-6">
      <StudentFormHeader title="Result" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {res.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !items ? (
        <Card className="px-5 py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the exams."}</Card>
      ) : !chosen ? (
        <Card className="px-5 py-14 text-center text-sm font-semibold text-foreground-muted">The school has not scheduled an exam yet</Card>
      ) : (
        <TeacherResults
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
