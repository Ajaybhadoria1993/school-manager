import { useCallback, useState } from "react";
import { Eye, Printer } from "lucide-react";
import { Button } from "@heroui/react";
import type { ExamClassRef, ExamDetail, ExamTimes } from "../../types";
import { previewRows, type PreviewPaper } from "../../utils/examPreview";
import { classesOfExam, classTiming, examDays, sheetDate, sheetDay, sheetNotes, timeWords } from "../../utils/exams";
import { timeRange } from "../../utils/sittings";
import { PrintPortal } from "../documents/PrintPortal";
import { AppModal } from "../ui/AppModal";
import { ChipPicker } from "../ui/ChipPicker";
import { DateSheet, sheetTable } from "./DateSheet";

const ONE = "class";
const ALL = "all";
const sameTime = (a: ExamTimes, b: ExamTimes) => a.startTime === b.startTime && a.endTime === b.endTime;

/** One class: No., Day, Date, Subject, Marks and the whole syllabus; a Time column only when a paper is not at the class's time. */
function ClassSheet({ exam, klass, papers }: { exam: ExamDetail; klass: ExamClassRef; papers: PreviewPaper[] }) {
  const timing = classTiming(exam, klass.id);
  const rows = previewRows(papers, klass.id);
  const showTime = rows.some((r) => !sameTime(r.times, timing));
  const syllabus = rows.some((r) => r.syllabus.length > 0);
  return (
    <DateSheet title={`${exam.name} · ${examDays(exam.startDate, exam.endDate)}`} forText={klass.name} time={showTime ? null : timeWords(timing, exam.reportBefore)} notes={sheetNotes(exam)}>
      <table aria-label={`Preview of ${klass.name}`} className={sheetTable}>
        <thead>
          <tr>
            <th scope="col" className="w-12">No.</th>
            <th scope="col" className="w-28">Day</th>
            <th scope="col" className="w-28">Date</th>
            <th scope="col">Subject</th>
            {showTime && <th scope="col">Time</th>}
            <th scope="col" className="w-52">Marks</th>
            {syllabus && <th scope="col" className="w-2/5">Syllabus</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key} className="break-inside-avoid">
              <td>{i + 1}</td>
              <td className="whitespace-nowrap">{sheetDay(r.date)}</td>
              <td className="whitespace-nowrap">{sheetDate(r.date)}</td>
              <td className="font-semibold">{r.part ? `${r.subject} (${r.part})` : r.subject}</td>
              {showTime && <td className="whitespace-nowrap">{timeRange(r.times)}</td>}
              <td>
                {r.marks}
                {r.split && <span className="block text-xs text-foreground-muted">{r.split}</span>}
              </td>
              {syllabus && <td className="whitespace-pre-line [overflow-wrap:anywhere]">{r.syllabus.join("\n") || "–"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </DateSheet>
  );
}

/** Every class at once, as a school puts it up: the days down the side, the classes across with the time of each (on top when all have one). */
function SchoolSheet({ exam, classes, papersOf }: { exam: ExamDetail; classes: ExamClassRef[]; papersOf: (classId: string) => PreviewPaper[] }) {
  const columns = classes.map((klass) => ({ klass, timing: classTiming(exam, klass.id), rows: previewRows(papersOf(klass.id), klass.id) }));
  const made = columns.filter((c) => c.rows.length > 0);
  const missing = columns.filter((c) => c.rows.length === 0).map((c) => c.klass.name);
  const days = [...new Set(made.flatMap((c) => c.rows.map((r) => r.date)))].sort();
  const one = made.every((c) => sameTime(c.timing, made[0].timing));
  return (
    <DateSheet title={`${exam.name} · ${examDays(exam.startDate, exam.endDate)}`} forText="All classes" time={one && made.length > 0 ? timeWords(made[0].timing, exam.reportBefore) : null} notes={sheetNotes(exam)}>
      <table aria-label="Preview of all classes" className={sheetTable}>
        <thead>
          <tr>
            <th scope="col" className="w-32">Date</th>
            {made.map((c) => (
              <th key={c.klass.id} scope="col" className="min-w-28">
                {c.klass.name}
                {!one && <span className="block text-xs font-semibold text-foreground-muted">{timeRange(c.timing)}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day} className="break-inside-avoid">
              <th scope="row" className="whitespace-nowrap">
                {sheetDate(day)}
                <span className="block text-xs font-normal text-foreground-muted">{sheetDay(day)}</span>
              </th>
              {made.map((c) => {
                const here = c.rows.filter((r) => r.date === day);
                return (
                  <td key={c.klass.id}>
                    {here.length === 0 && <span className="text-foreground-muted">–</span>}
                    {here.map((r) => (
                      <span key={r.key} className="block">
                        <span className="font-semibold">{r.part ? `${r.subject} (${r.part})` : r.subject}</span>
                        {!sameTime(r.times, c.timing) && <span className="block text-xs text-foreground-muted">{timeRange(r.times)}</span>}
                      </span>
                    ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {missing.length > 0 && <p className="mt-2 text-sm text-foreground-muted print:hidden">{`No timetable yet: ${missing.join(", ")}`}</p>}
    </DateSheet>
  );
}

/**
 * Preview of an exam's timetable (2027-01-01, the owner: "ek Preview ka button do jisme poora time table dekh paun"): the class on screen, with the rows still being
 * written in it, or all the classes of the exam in one table; Print prints what is shown.
 */
export function ExamPreview({ exam, klass, papers, onClose }: { exam: ExamDetail; klass: ExamClassRef; /** Of the class on screen: saved, and being written. */ papers: PreviewPaper[]; onClose: () => void }) {
  const classes = classesOfExam(exam);
  const papersOf = (id: string): PreviewPaper[] => (id === klass.id ? papers : exam.papers.filter((p) => p.classIds.includes(id)));
  const any = classes.some((c) => papersOf(c.id).length > 0);
  const [shown, setShown] = useState(ONE);
  const [printing, setPrinting] = useState(false);
  const printed = useCallback(() => setPrinting(false), []);
  const empty = shown === ONE ? papers.length === 0 : !any;
  const sheet = shown === ONE ? <ClassSheet exam={exam} klass={klass} papers={papers} /> : <SchoolSheet exam={exam} classes={classes} papersOf={papersOf} />;

  return (
    <AppModal title="Exam timetable" icon={Eye} asks={false} size="lg" dialogClassName="sm:max-w-[64rem]!" inlineHeader onClose={onClose}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {classes.length > 1 ? (
          <ChipPicker
            label="Show"
            value={shown}
            options={[
              { value: ONE, label: klass.name },
              { value: ALL, label: "All classes" },
            ]}
            onChange={setShown}
          />
        ) : (
          <span />
        )}
        <Button variant="secondary" isDisabled={empty} onPress={() => setPrinting(true)}>
          <Printer className="size-4" aria-hidden />
          Print
        </Button>
      </div>
      {empty ? <p className="py-10 text-center text-sm text-foreground-muted">No subject yet</p> : sheet}
      {printing && (
        <PrintPortal onDone={printed}>
          <style>{`@media print { @page { size: A4 ${shown === ALL ? "landscape" : "portrait"}; margin: 8mm; } }`}</style>
          {sheet}
        </PrintPortal>
      )}
    </AppModal>
  );
}
