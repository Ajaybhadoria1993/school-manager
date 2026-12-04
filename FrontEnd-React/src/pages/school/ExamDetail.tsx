import { useState } from "react";
import { Link, useParams } from "react-router";
import { Archive, ArchiveRestore, CalendarDays, ClipboardList, Clock3, Pencil, UsersRound } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useGetExamQuery, useSetExamActiveMutation } from "../../redux/api/examsApi";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { getApiError } from "../../utils/apiErrors";
import { clock12, examDays } from "../../utils/exams";
import { ExamDialog } from "../../components/exams/ExamDialog";
import { ExamTimetable } from "../../components/exams/ExamTimetable";
import { INACTIVE_LOOK, STATUS_LOOK, classesText, papersText } from "../../components/exams/look";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { AppModal } from "../../components/ui/AppModal";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { useResultModal } from "../../components/ui/ResultModal";
import { Skeleton } from "../../components/ui/Skeleton";

/**
 * One exam (`/school/exams/:id`): what it is, whom it is for and whether it has come, and its timetable (the same as the Exam Time Table tab:
 * whom it is for and which classes have one yet, Add timetable, by class or by date). The exam itself is changed from the top, and made inactive
 * there: an exam is never deleted (2026-12-04, the marks given to children stay), and an inactive one is only read until it is made active again.
 * Every action ends in a window that says so.
 */
export default function ExamDetailPage() {
  // A year that is over is only looked at: the exam and its timetable are not changed (the server refuses it too).
  const readOnly = useReadOnlyYear();
  const { id = "" } = useParams();
  const res = useGetExamQuery(id);
  const [setActive, { isLoading: switching }] = useSetExamActiveMutation();
  const [changingExam, setChangingExam] = useState(false);
  const [asking, setAsking] = useState(false);
  const result = useResultModal();
  const exam = res.data?.data;

  async function switchTo(active: boolean) {
    if (!exam) return;
    try {
      await setActive({ id: exam.id, active }).unwrap();
      setAsking(false);
      if (active) result.done("Made active", `${exam.name} is back, with its papers and marks.`);
      else result.done("Made inactive", `${exam.name} is inactive. Nothing was removed.`);
    } catch (err) {
      setAsking(false);
      result.failed(active ? "Could not make it active" : "Could not make it inactive", getApiError(err)?.message ?? "Please try again.");
    }
  }

  const inactive = exam?.active === false;
  const actions =
    exam && !readOnly ? (
      inactive ? (
        <Button loading={switching} onClick={() => void switchTo(true)}>
          <ArchiveRestore className="size-4" aria-hidden />
          Make active
        </Button>
      ) : (
        <>
          <Button variant="secondary" aria-label="Change exam" onClick={() => setChangingExam(true)}>
            <Pencil className="size-4" aria-hidden />
          </Button>
          <Button variant="secondary" onClick={() => setAsking(true)}>
            <Archive className="size-4" aria-hidden />
            Make inactive
          </Button>
        </>
      )
    ) : undefined;
  const look = exam ? (inactive ? INACTIVE_LOOK : STATUS_LOOK[exam.status]) : null;
  const marked = exam?.markedStudents ?? 0;
  // What stays when it is made inactive: its papers, and the marks when there are any.
  const keeps = !exam || exam.paperCount === 0 ? "The exam is kept." : `Its ${papersText(exam.paperCount)}${marked > 0 ? " and all marks are" : exam.paperCount === 1 ? " is" : " are"} kept.`;

  return (
    <div className="space-y-6">
      <StudentFormHeader title={exam?.name ?? "Exam"} crumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Exam", to: "/school/exams" }]} actions={actions} />

      {res.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !exam ? (
        <Card className="space-y-3 px-5 py-8 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the exam."}</p>
          <Link to="/school/exams" className="text-sm font-semibold text-primary hover:underline">
            Back to Exam
          </Link>
        </Card>
      ) : (
        <>
          <Card role="region" aria-label="About the exam" className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wide text-primary-deep">{exam.typeLabel}</span>
              {look && <Badge tone={look.tone}>{look.label}</Badge>}
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-foreground">
              {exam.audience && (
                <span className="flex items-center gap-2">
                  <UsersRound className="size-4 text-foreground-muted" aria-hidden />
                  {exam.audience.label}
                </span>
              )}
              <span className="flex items-center gap-2">
                <CalendarDays className="size-4 text-foreground-muted" aria-hidden />
                {examDays(exam.startDate, exam.endDate)}
              </span>
              {exam.full && exam.schoolHours && (
                <span className="flex items-center gap-2">
                  <Clock3 className="size-4 text-foreground-muted" aria-hidden />
                  School {clock12(exam.schoolHours.start)} to {clock12(exam.schoolHours.end)}
                </span>
              )}
              {exam.reportBefore ? (
                <span className="flex items-center gap-2 font-semibold">
                  <Clock3 className="size-4 text-foreground-muted" aria-hidden />
                  {`Come ${exam.reportBefore} minutes before the exam`}
                </span>
              ) : null}
              {exam.paperCount > 0 && (
                <span className="flex items-center gap-2">
                  <ClipboardList className="size-4 text-foreground-muted" aria-hidden />
                  {papersText(exam.paperCount)}
                  <span className="text-foreground-muted"> · {classesText(exam.classCount)}</span>
                </span>
              )}
            </div>
            {exam.note && <p className="text-sm text-foreground">{exam.note}</p>}
          </Card>

          <ExamTimetable key={exam.id} exam={exam} />
        </>
      )}

      {exam && changingExam && (
        <ExamDialog
          exam={exam}
          onClose={() => setChangingExam(false)}
          onSaved={(saved) => {
            setChangingExam(false);
            result.done("Saved", `${saved.name} is changed.`);
          }}
        />
      )}
      {exam && asking && (
        <AppModal
          title={`Make ${exam.name} inactive?`}
          icon={Archive}
          size="sm"
          busy={switching}
          onClose={() => setAsking(false)}
          footer={
            <>
              <HeroButton variant="secondary" onPress={() => setAsking(false)} isDisabled={switching}>
                Cancel
              </HeroButton>
              <HeroButton variant="primary" isPending={switching} onPress={() => void switchTo(false)}>
                Make inactive
              </HeroButton>
            </>
          }
        >
          <div className="space-y-3 text-sm text-foreground">
            {marked > 0 && (
              <p className="rounded-lg border border-warning-line bg-warning-soft px-3 py-2 font-semibold text-warning">{`Marks of ${marked} ${marked === 1 ? "student is" : "students are"} entered in this exam.`}</p>
            )}
            <p>{`${keeps} Teachers and parents do not see it until you make it active again.`}</p>
          </div>
        </AppModal>
      )}
      {result.modal}
    </div>
  );
}
