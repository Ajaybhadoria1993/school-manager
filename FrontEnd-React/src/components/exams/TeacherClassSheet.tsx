import { useState, type ReactNode } from "react";
import { useGetTeacherClassResultsQuery } from "../../redux/api/examsApi";
import { getApiError } from "../../utils/apiErrors";
import { matchesStudent } from "../../utils/exams";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { PrintButtons } from "../print/PrintButtons";
import { classResultSheet } from "../../utils/sheets/exams";
import { todayInIndia } from "../../utils/students";
import { ClassReportBar } from "./ClassReportBar";
import { ClassTable } from "./ClassTable";
import { StudentSearch } from "./StudentSearch";

const note = "px-5 py-12 text-center text-sm font-semibold text-foreground-muted";

/**
 * A class teacher's My class marksheet (2026-12-09, user: "class teacher ke paas marksheet dikhe, exam se pehle hi; subject teachers marks dalenge to
 * aate jayenge"): every class they hold as one table, every subject of the exam a column. Read only: the marks are written by each subject's teacher
 * on their own sheet and show here the moment they are saved. A subject not held yet is a blank column with its day.
 */
export function TeacherClassSheet({ examId, examPicker }: { examId: string; examPicker: ReactNode }) {
  const res = useGetTeacherClassResultsQuery(examId, { refetchOnMountOrArgChange: true });
  const classes = res.currentData?.data.classes;
  const [search, setSearch] = useState("");

  return (
    <div className="space-y-4">
      <div data-filters className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {examPicker}
        <StudentSearch value={search} onChange={setSearch} className="w-full sm:w-64" />
      </div>
      {!classes ? (
        res.error && !res.isFetching ? (
          <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the marksheet."}</Card>
        ) : (
          <Skeleton className="h-64 rounded-2xl" />
        )
      ) : classes.length === 0 ? (
        <Card className={note}>No paper of this exam is set for your class yet</Card>
      ) : (
        classes.map((c) => {
          const students = c.students.filter((s) => matchesStudent(s, search));
          return (
            <section key={`${c.classId}:${c.sectionId ?? "none"}`} aria-label={c.label} className="space-y-2">
              {classes.length > 1 && <h2 className="text-sm font-bold text-foreground">{c.label}</h2>}
              <ClassReportBar examId={examId} unit={{ classId: c.classId, sectionId: c.sectionId, label: c.label, students: c.students.length, report: c.report }} />
              {c.students.length > 0 && (
                <div className="flex flex-wrap justify-end gap-2">
                  <PrintButtons make={() => [classResultSheet(c, res.currentData!.data.exam.name, todayInIndia())]} disabled={res.isFetching} />
                </div>
              )}
              {c.students.length === 0 ? <Card className={note}>{`No children in ${c.label} yet`}</Card> : students.length === 0 ? <Card className={note}>No student of this class matches that</Card> : <ClassTable result={{ ...c, students }} />}
            </section>
          );
        })
      )}
    </div>
  );
}
