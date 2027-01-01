import type { MarkLine, MarksSheet } from "../../types";
import { allAbsent, marksWords, withAbsent, type Entry } from "../../utils/examMarks";
import { LineBox } from "../exams/LineBox";

/** The child whose marks are asked to be changed, with the boxes of their sheet. */
export interface AskedMarks {
  student: Pick<MarksSheet["students"][number], "id" | "marks" | "absent" | "grade" | "parts">;
  lines: MarkLine[];
  outOf: number | null;
  grades: string[];
  byGrade: boolean;
}

const EMPTY = { marks: "", grade: null };

/** The new marks of a request (2027-01-01, the owner): the school admin accepts this number, and it is saved as they accept. */
export function NewMarks({ of, entry, onChange }: { of: AskedMarks; entry: Entry; onChange: (next: Entry) => void }) {
  const { student, lines, outOf, grades, byGrade } = of;
  const lined = lines.length > 0;
  return (
    <div className="space-y-2">
      <p className="text-sm text-foreground-muted">
        Now: <span className="font-semibold text-foreground">{marksWords(student, outOf)}</span>
      </p>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        {lined ? (
          lines.map((line, i) => (
            <div key={line.name} className="space-y-1">
              <span className="block text-sm font-semibold text-foreground">{line.max === null ? line.name : `${line.name} / ${line.max}`}</span>
              <LineBox
                line={line}
                grades={grades}
                asGrade={byGrade}
                label={`New ${line.name}`}
                absentLabel={`Absent in ${line.name}`}
                disabled={!!line.opens}
                value={entry.parts?.[i] ?? EMPTY}
                onChange={(box) => onChange({ ...entry, parts: lines.map((_, k) => (k === i ? box : (entry.parts?.[k] ?? EMPTY))) })}
              />
            </div>
          ))
        ) : (
          <div className="space-y-1">
            <span className="block text-sm font-semibold text-foreground">{byGrade ? "New grade" : `New marks${outOf ? ` / ${outOf}` : ""}`}</span>
            <LineBox
              line={{ name: "", max: byGrade ? null : outOf }}
              grades={grades}
              asGrade={byGrade}
              label={byGrade ? "New grade" : "New marks"}
              disabled={entry.absent}
              value={{ marks: entry.marks, grade: entry.grade ?? null }}
              onChange={(box) => onChange({ marks: box.marks, grade: box.grade, absent: false })}
            />
          </div>
        )}
        <label className="flex h-10 cursor-pointer items-center gap-2 text-sm font-semibold text-foreground-muted">
          <input type="checkbox" className="size-4 accent-primary" checked={allAbsent(entry, lines)} onChange={(e) => onChange(withAbsent(entry, e.target.checked, lines))} />
          {lined ? "Absent in all" : "Absent"}
        </label>
      </div>
    </div>
  );
}
