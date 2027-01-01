import { shortDay } from "../../utils/calendar";
import { RESULT_TABLE, absentInText } from "../../utils/exams";
import type { ClassResult } from "../../types";
import { Card } from "../ui/Card";
import { StudentTags } from "../students/StudentTags";

export const RESULT_HEAD = "bg-surface-muted/50 text-xs font-bold uppercase tracking-wide text-foreground-muted";
const percent = (v: number | null) => (v === null ? "–" : `${v}%`);

/**
 * One class (section) as a marksheet: every child a row, every subject of the exam a column with what it is out of, then the total and percent
 * (2026-12-09, the class teacher's My class and the school's Result use it). A subject whose paper has not been held yet is a blank column that
 * says from which day its marks are entered.
 */
export function ClassTable({ result }: { result: ClassResult }) {
  // A subject with two papers (theory and practical) says the day of each.
  const twice = (id: string) => result.papers.filter((p) => p.subject.id === id).length > 1;
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        {/* Set widths, not the content's: the tables of several classes (a name search) stand column under column. */}
        <table aria-label={`Result of ${result.label}`} className={`${RESULT_TABLE} table-fixed`} style={{ minWidth: `${34 + result.papers.length * 7}rem` }}>
          <thead className={RESULT_HEAD}>
            <tr className="align-bottom">
              <th scope="col" className="w-24 px-5 py-3">Roll no.</th>
              <th scope="col" className="w-72 px-4 py-3">Student</th>
              {result.papers.map((p) => (
                <th key={p.id} scope="col" className="px-4 py-3">
                  <span className="block">{twice(p.subject.id) ? `${p.subject.name}, ${shortDay(p.date)}` : p.subject.name}</span>
                  {p.gradeOnly && <span className="block font-medium normal-case">Grade</span>}
                  {p.maxMarks !== null && <span className="block font-medium normal-case">{`out of ${p.maxMarks}`}</span>}
                  {!p.held && <span className="block font-medium normal-case">{`on ${shortDay(p.date)}`}</span>}
                </th>
              ))}
              <th scope="col" className="w-36 px-4 py-3">Total</th>
              <th scope="col" className="w-28 px-4 py-3">Percent</th>
            </tr>
          </thead>
          <tbody>
            {result.students.map((s) => (
              <tr key={s.id} className="transition-colors hover:bg-surface-muted/40">
                <td className="px-5 py-2.5 font-semibold text-foreground">{s.rollNumber ?? "–"}</td>
                <td className="px-4 py-2.5">
                  <span className="block font-semibold text-foreground">{s.name}<StudentTags id={s.id} /></span>
                  <span className="block text-xs text-foreground-muted">{s.admissionNumber}</span>
                </td>
                {s.results.map((r, i) => (
                  <td key={result.papers[i].id} className="px-4 py-2.5 text-foreground">
                    {s.notTaking?.includes(result.papers[i].id) ? (
                      <span className="text-xs text-foreground-muted">Does not take</span>
                    ) : !r ? <span className="text-foreground-muted">–</span> : r.absent ? <span className="font-semibold text-danger">Absent</span> : (
                      <>
                        {r.grade ?? r.marks}
                        {r.gradesIn && <span className="block text-xs font-semibold text-foreground-muted">{r.gradesIn.join(", ")}</span>}
                        {absentInText(r.absentIn) && <span className="block text-xs font-semibold text-danger">{absentInText(r.absentIn)}</span>}
                      </>
                    )}
                  </td>
                ))}
                <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-foreground">{s.total === null ? "–" : `${s.total} / ${s.outOf}`}</td>
                <td className="px-4 py-2.5 font-bold text-foreground">{percent(s.percent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
