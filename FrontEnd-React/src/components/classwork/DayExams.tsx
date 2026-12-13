import { DoorOpen, FileText } from "lucide-react";
import type { MyDayDuty, MyExamClass } from "../../types";
import { clock12, comeBy } from "../../utils/exams";

/**
 * The exams of one day as a teacher has them (2026-12-03, the exam's time first for the classes that write it): each of their classes writing an
 * exam, with its papers and the time to come, and the room they are on duty in. Nothing when the day has neither.
 */
export function DayExams({ exams = [], duties = [] }: { exams?: MyExamClass[]; duties?: MyDayDuty[] }) {
  if (exams.length === 0 && duties.length === 0) return null;
  const when = (from: string, to: string, report: string | null) => [`${clock12(from)} to ${clock12(to)}`, comeBy(report)].filter(Boolean).join(" · ");
  return (
    <ul aria-label="Exams of the day" className="space-y-1.5">
      {duties.map((d) => (
        <li key={`${d.examId}:${d.room}`} className="flex items-start gap-3 rounded-xl border border-warning-line bg-warning-soft px-3 py-2.5 text-sm">
          <DoorOpen className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <div className="min-w-0">
            <p className="font-bold text-foreground">{`Exam duty: ${d.room}`}</p>
            <p className="text-foreground">{when(d.startTime, d.endTime, d.reportTime)}</p>
            <p className="text-foreground-muted">{[d.examName, d.with.length > 0 ? `with ${d.with.join(" and ")}` : null].filter(Boolean).join(" · ")}</p>
          </div>
        </li>
      ))}
      {exams.map((e) => (
        <li key={`${e.classId}:${e.sectionId ?? ""}`} className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary-soft px-3 py-2.5 text-sm">
          <FileText className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0">
            <p className="font-bold text-primary-deep">{`${e.label}: ${e.names.join(" and ")}`}</p>
            <p className="text-foreground">{when(e.startTime, e.endTime, e.reportTime)}</p>
            <p className="text-foreground-muted">{e.papers.map((p) => `${p.subject} ${clock12(p.startTime)}`).join(", ")}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
