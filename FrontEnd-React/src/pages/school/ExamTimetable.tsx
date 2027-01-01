import { useState } from "react";
import { useCan } from "../../hooks/useCan";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useGetClassExamsQuery } from "../../redux/api/examsApi";
import { getApiError } from "../../utils/apiErrors";
import { sectionedName } from "../../utils/academics";
import { clock12, comeBy, commonTime, examDays, sheetDate, sheetDay, sheetNotes } from "../../utils/exams";
import { outOfText } from "../../utils/paperParts";
import type { ClassExam } from "../../types";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { DateSheet, sheetTable } from "../../components/exams/DateSheet";
import { ExamSchedule } from "../../components/exams/ExamSchedule";
import { OtherDays } from "../../components/exams/OtherDays";
import { TopicButton } from "../../components/exams/Syllabus";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { Select } from "../../components/ui/Select";
import { Skeleton } from "../../components/ui/Skeleton";

const byTime = (a: { date: string; startTime: string }, b: { date: string; startTime: string }) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime);

/** One exam of the class as a printed date sheet: No., Day, Date, Subject (and its Topic button), a Time column only while the papers' times differ, Marks. */
function ExamSheet({ exam, forText }: { exam: ClassExam; forText: string }) {
  if (exam.papers.length === 0) {
    return (
      <section aria-label={exam.name}>
        <Card className="px-5 py-4">
          <p className="font-bold text-foreground">{exam.name}</p>
          <p className="text-sm text-foreground-muted">
            {examDays(exam.startDate, exam.endDate)} · <span>Timetable not made yet</span>
          </p>
        </Card>
      </section>
    );
  }
  const papers = [...exam.papers].sort(byTime);
  const time = commonTime(papers);
  const marks = papers.some((p) => p.maxMarks !== null || p.gradeOnly);
  return (
    <section aria-label={exam.name}>
      <DateSheet title={`${exam.name} · ${examDays(exam.startDate, exam.endDate)}`} forText={forText} time={time} notes={sheetNotes(exam)}>
        <table aria-label={`Exams of ${forText}`} className={sheetTable}>
          <thead>
            <tr>
              <th scope="col" className="w-12">No.</th>
              <th scope="col" className="w-36">Day</th>
              <th scope="col" className="w-32">Date</th>
              <th scope="col">Subject</th>
              {!time && <th scope="col" className="w-48">Time</th>}
              {marks && <th scope="col" className="w-20">Marks</th>}
            </tr>
          </thead>
          <tbody>
            {papers.map((p, i) => (
              <tr key={p.id}>
                <td>{i + 1}</td>
                <td className="whitespace-nowrap">{sheetDay(p.date)}</td>
                <td className="whitespace-nowrap">{sheetDate(p.date)}</td>
                <td>
                  <span className="font-semibold">{p.subject.name}</span>
                  <TopicButton name={p.subject.name} topic={p.topic} parts={p.chapters || (p.chapterFiles?.length ?? 0) > 0 ? [{ key: p.id, text: p.chapters ?? "", files: p.chapterFiles }] : []} />
                  <OtherDays days={p.otherDays} />
                  {p.holiday && (
                    <span className="mt-1 block">
                      <Badge tone="warning">Holiday: {p.holiday}</Badge>
                    </span>
                  )}
                </td>
                {!time && (
                  <td className="whitespace-nowrap">
                    {`${clock12(p.startTime)} to ${clock12(p.endTime)}`}
                    {p.reportTime && <span className="block text-xs font-semibold text-primary-deep">{comeBy(p.reportTime)}</span>}
                  </td>
                )}
                {marks && <td>{outOfText(p)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </DateSheet>
    </section>
  );
}

/** The class's exams of the year, one date sheet each. One read per class. */
function ClassSheets({ classId, sectionId, label }: { classId: string; sectionId: string | null; label: string }) {
  const res = useGetClassExamsQuery({ classId, sectionId });
  const exams = res.data?.data.items;
  if (res.isLoading) return <Skeleton className="h-64 rounded-2xl" aria-busy="true" />;
  if (!exams) return <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the exams."}</Card>;
  if (exams.length === 0) return <Card className="px-5 py-8 text-center text-sm text-foreground-muted">No exam or test yet</Card>;
  const forText = res.data?.data.label ?? label;
  return (
    <div className="space-y-5">
      {exams.map((exam) => (
        <ExamSheet key={exam.id} exam={exam} forText={forText} />
      ))}
    </div>
  );
}

/**
 * Timetable > Exam timetable (`/school/exam-timetable`): whoever has "Test & Exam" (`exams.manage`) makes the exams' timetables here, as a table of schedules
 * with an Add exam schedule form (2026-12-09, the owner's reference screenshot; the Exam page's Exam Time Table tab is gone). Anyone else (the reception's, 2026-12-07)
 * gets the look-only view: a class's exams, each as the school's date sheet, no exam made or changed and no marks. It opens on the first class (the owner:
 * "pehli class selected ho, abhi blank aata hai"), so the page is never empty.
 */
export default function ExamTimetablePage() {
  return useCan()("exams.manage") ? <ExamSchedule /> : <ClassExamSheets />;
}

function ClassExamSheets() {
  const structure = useGetStructureQuery();
  const [chosen, setChosen] = useState("");
  const classes = structure.data?.data.classes ?? [];
  const options = classes.flatMap((c) =>
    c.sections.length === 0
      ? [{ value: `${c.id}|`, label: c.name }]
      : c.sections.map((s) => ({ value: `${c.id}|${s.id}`, label: sectionedName(c.name, s.name, c.sections.length) }))
  );
  const unit = options.some((o) => o.value === chosen) ? chosen : (options[0]?.value ?? "");
  const [classId, sectionId] = unit ? unit.split("|") : ["", ""];
  const label = options.find((o) => o.value === unit)?.label ?? "";

  return (
    <div className="space-y-5">
      <StudentFormHeader title="Exam timetable" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {structure.isLoading ? (
        <Skeleton className="h-12 max-w-xs rounded-xl" aria-busy="true" />
      ) : structure.error ? (
        <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(structure.error)?.message ?? "Could not load the classes."}</Card>
      ) : options.length === 0 ? (
        <Card className="px-5 py-8 text-center text-sm text-foreground-muted">No class yet</Card>
      ) : (
        <>
          <div className="max-w-xs">
            <Select aria-label="Class" options={options} value={unit} onChange={setChosen} />
          </div>
          <ClassSheets key={unit} classId={classId} sectionId={sectionId || null} label={label} />
        </>
      )}
    </div>
  );
}
