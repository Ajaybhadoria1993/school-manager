import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { useSearchParams } from "react-router";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useGetClassResultQuery, useGetExamResultsQuery, useSearchExamResultsQuery } from "../../redux/api/examsApi";
import type { ClassResult, ClassSummary } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { RESULT_TABLE, matchesStudent } from "../../utils/exams";
import { PrintButtons } from "../print/PrintButtons";
import { classResultSheet } from "../../utils/sheets/exams";
import { todayInIndia } from "../../utils/students";
import { ClassReportBar } from "./ClassReportBar";
import { ClassTable, RESULT_HEAD as head } from "./ClassTable";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { SearchSelect } from "../ui/SearchSelect";
import { Skeleton } from "../ui/Skeleton";
import { StudentSearch } from "./StudentSearch";

const ALL = "all";
const keyOf = (c: { classId: string; sectionId: string | null }) => `${c.classId}:${c.sectionId ?? "none"}`;
const percent = (v: number | null) => (v === null ? "–" : `${v}%`);
const note = "px-5 py-12 text-center text-sm font-semibold text-foreground-muted";

/** Where a class's report cards stand, in one word: Published, Ready to publish (every mark is in) or Waiting for marks. */
const standing = (report: ClassSummary["report"]) => (report.published ? { word: "Published", tone: "success" as const } : report.ready ? { word: "Ready", tone: "info" as const } : { word: "Waiting", tone: "warning" as const });

/**
 * The body of the Result page (2026-12-04, user: "admin side bhi Result tab: sab bachchon ka result, kis class ka kaisa gaya"): how each class did in the exam, and,
 * with a class chosen (from its row or the Class list on the exam's line), every child of it with their marks paper by paper, total and percent.
 * A student is found by name from either view: on all classes the matches are shown under their own class (each class has its own subjects),
 * in a class its table is narrowed. The marks are the teachers' (read only); the report cards are the school's to publish too (2026-12-17): a column says where
 * each class stands, and an opened class has the class teacher's bar (Preview, Publish, Take back).
 */
export function ExamResults({ examId, examName, examPicker }: { examId: string; examName: string; examPicker: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const res = useGetExamResultsQuery(examId, { refetchOnMountOrArgChange: true });
  const classes = res.currentData?.data.classes;
  const section = params.get("section");
  // An address that names a class and no section opens its first one.
  const chosen = classes?.find((c) => c.classId === params.get("class") && (!section || c.sectionId === section));
  const [search, setSearch] = useState("");
  // The server is asked once the typing stops, not at every key.
  const typed = useDebouncedValue(search.trim(), 300);

  const choose = (next: ClassSummary | null) =>
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      if (next) p.set("class", next.classId);
      else p.delete("class");
      if (next?.sectionId) p.set("section", next.sectionId);
      else p.delete("section");
      return p;
    });

  return (
    <div className="space-y-4">
      <div data-filters className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {examPicker}
        {classes && classes.length > 0 && (
          <Field id="result-class" label="Class" quiet className="w-full sm:w-56">
            <SearchSelect
              id="result-class"
              value={chosen ? keyOf(chosen) : ALL}
              onChange={(key) => choose(classes.find((c) => keyOf(c) === key) ?? null)}
              options={[{ value: ALL, label: "All classes" }, ...classes.map((c) => ({ value: keyOf(c), label: c.label }))]}
            />
          </Field>
        )}
        {classes && classes.length > 0 && <StudentSearch value={search} onChange={setSearch} className="w-full sm:w-64" />}
        {chosen && (
          <p className="pb-2.5 text-sm text-foreground-muted">
            {[
              `${chosen.students} ${chosen.students === 1 ? "student" : "students"}`,
              `${chosen.done} of ${chosen.subjects} ${chosen.subjects === 1 ? "subject" : "subjects"} marked`,
              ...(chosen.average === null ? [] : [`Average ${chosen.average}%`, `Highest ${chosen.highest}%`]),
            ].join(" · ")}
          </p>
        )}
      </div>

      {!classes ? (
        res.error && !res.isFetching ? (
          <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the result."}</Card>
        ) : (
          <Skeleton className="h-64 rounded-2xl" />
        )
      ) : classes.length === 0 ? (
        <Card className={note}>No paper has been set yet</Card>
      ) : chosen ? (
        <div className="space-y-4">
          <ClassReportBar examId={examId} unit={chosen} />
          <OfClass examId={examId} exam={examName} classId={chosen.classId} sectionId={chosen.sectionId} search={search} />
        </div>
      ) : search.trim().length >= 2 ? (
        <Found examId={examId} search={search.trim()} typed={typed} onClass={(c) => choose(classes.find((x) => keyOf(x) === keyOf(c)) ?? null)} />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table aria-label="How each class did" className={`${RESULT_TABLE} min-w-[40rem]`}>
              <thead className={head}>
                <tr>
                  <th scope="col" className="px-5 py-3">Class</th>
                  <th scope="col" className="px-4 py-3">Students</th>
                  <th scope="col" className="px-4 py-3">Subjects marked</th>
                  <th scope="col" className="px-4 py-3">Class average</th>
                  <th scope="col" className="px-4 py-3">Highest</th>
                  <th scope="col" className="px-4 py-3">Report cards</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => (
                  // The whole row opens the class (2027-01-01, the owner); the name stays a button for the keyboard, and its click is the row's.
                  <tr key={keyOf(c)} onClick={() => choose(c)} className="group cursor-pointer transition-colors hover:bg-surface-muted/40">
                    <th scope="row" className="px-5 py-2.5 text-left">
                      <button type="button" className="cursor-pointer rounded font-bold text-primary-deep group-hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
                        {c.label}
                      </button>
                    </th>
                    <td className="px-4 py-2.5 text-foreground">{c.students}</td>
                    <td className="px-4 py-2.5 text-foreground">{`${c.done} of ${c.subjects}`}</td>
                    <td className="px-4 py-2.5 font-semibold text-foreground">{percent(c.average)}</td>
                    <td className="px-4 py-2.5 text-foreground">{percent(c.highest)}</td>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center justify-between gap-3">
                        <Badge tone={standing(c.report).tone}>{standing(c.report).word}</Badge>
                        <ChevronRight className="size-4 shrink-0 text-foreground-muted group-hover:text-primary-deep" aria-hidden />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function Found({ examId, search, typed, onClass }: { examId: string; search: string; typed: string; onClass: (result: ClassResult) => void }) {
  const res = useSearchExamResultsQuery({ examId, q: typed }, { skip: typed.length < 2, refetchOnMountOrArgChange: true });
  const found = typed === search ? res.currentData?.data : undefined;

  if (!found) {
    if (res.error && !res.isFetching) return <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not search the result."}</Card>;
    return <Skeleton className="h-40 rounded-2xl" />;
  }
  if (found.classes.length === 0) return <Card className={note}>No student of this exam matches that</Card>;
  return (
    <div className="space-y-5">
      {found.classes.map((result) => (
        <section key={keyOf(result)} className="space-y-2">
          <button type="button" onClick={() => onClass(result)} className="rounded text-sm font-bold text-primary-deep hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
            {result.label}
          </button>
          <ClassTable result={result} />
        </section>
      ))}
      {found.more && <p className="text-sm font-semibold text-foreground-muted">Only the first 50 are shown. Type more of the name.</p>}
    </div>
  );
}

function OfClass({ examId, exam, classId, sectionId, search }: { examId: string; exam: string; classId: string; sectionId: string | null; search: string }) {
  const res = useGetClassResultQuery({ examId, classId, sectionId }, { refetchOnMountOrArgChange: true });
  const result = res.currentData?.data;

  if (!result) {
    if (res.error && !res.isFetching) return <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the result."}</Card>;
    return <Skeleton className="h-64 rounded-2xl" />;
  }
  if (result.students.length === 0) return <Card className={note}>{`No children in ${result.label} yet`}</Card>;
  const students = result.students.filter((s) => matchesStudent(s, search));
  if (students.length === 0) return <Card className={note}>No student of this class matches that</Card>;
  return (
    <>
      {/* The paper is the whole class, whatever name is searched. */}
      <div className="flex flex-wrap justify-end gap-2">
        <PrintButtons make={() => [classResultSheet(result, exam, todayInIndia())]} disabled={res.isFetching} />
      </div>
      <ClassTable result={{ ...result, students }} />
    </>
  );
}
