import { useState, type ReactNode } from "react";
import { useChangeLock } from "../../hooks/useChangeLock";
import { isLocked, mayChangeNow } from "../../utils/changeRequests";
import { ChangeTill } from "../requests/ChangeTill";
import { MarkHistory } from "../requests/MarkHistory";
import { LockedActions } from "../requests/LockedActions";
import { useConfirmUpload } from "../requests/useConfirmUpload";
import { useSearchParams } from "react-router";
import { Save } from "lucide-react";
import { examsApi, useGetMarksSheetQuery, useGetTeacherResultsQuery, useSaveExamMarksMutation } from "../../redux/api/examsApi";
import { useAppDispatch } from "../../redux/hooks";
import type { MarksSheet, TeacherMarksheet } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { shortDay } from "../../utils/calendar";
import { NO_LINES, allAbsent, isFilled, lineOpen, linesProblem, outOfLines, savedAsOneNumber, savedEntry, sendOf, withAbsent, type Entry } from "../../utils/examMarks";
import { RESULT_TABLE, isHalfMark, matchesStudent, weekdayDay } from "../../utils/exams";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { GradeKey } from "./GradeKey";
import { LineBox } from "./LineBox";
import { NotListedNote } from "./NotListedNote";
import { WAYS, wayOf, type Way } from "../../utils/gradeEntry";
import { StudentSearch } from "./StudentSearch";
import { LeaveGuard } from "../ui/LeaveGuard";

/** What the teacher has typed in one marksheet and not saved yet. */
type Draft = { outOf?: string; rows: Record<string, Entry> };

const keyOf = (s: TeacherMarksheet) => `${s.paperId}:${s.classId}:${s.sectionId ?? "none"}`;
const markText = (v: string) => v.replace(/[^\d.]/g, "").slice(0, 6);

/**
 * The body of a teacher's Result page (2026-12-04, user: "har teacher ke paas marksheet aa jaye blank; exam hote hi sab bachchon ki list; kitne marks aaye aur kitne mein
 * se, dono dynamic; har teacher apne subject ke liye"): one marksheet per paper and class of a subject they teach, chosen in a list that says where
 * each stands (the first whose marks are due opens). Every child is on it; the teacher writes what the class's sheet is out of and each child's marks
 * (or ticks Absent) and presses Save marks. A paper still to come shows its blank sheet, closed. The exam's dropdown is on the same line.
 */
export function TeacherResults({ examId, examPicker }: { examId: string; examPicker: ReactNode }) {
  const res = useGetTeacherResultsQuery(examId, { refetchOnMountOrArgChange: true });
  const sheets = res.currentData?.data.sheets;

  if (!sheets || sheets.length === 0) {
    return (
      <div className="space-y-4">
        {examPicker}
        {sheets ? (
          <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">No paper of this exam is of a subject you teach</Card>
        ) : res.error && !res.isFetching ? (
          <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the marksheets."}</Card>
        ) : (
          <Skeleton className="h-64 rounded-2xl" />
        )}
      </div>
    );
  }
  return <Marksheets key={examId} sheets={sheets} examPicker={examPicker} />;
}

function Marksheets({ sheets, examPicker }: { sheets: TeacherMarksheet[]; examPicker: ReactNode }) {
  const [params, setParams] = useSearchParams();
  // The one opened by itself stays: saving it must not jump to the next one.
  const [first] = useState(() => keyOf(sheets.find((s) => s.held && s.marked < s.children) ?? sheets.find((s) => s.held) ?? sheets[0]));
  const chosen = sheets.find((s) => keyOf(s) === params.get("sheet")) ?? sheets.find((s) => keyOf(s) === first) ?? sheets[0];
  const key = keyOf(chosen);
  const unit = { paperId: chosen.paperId, classId: chosen.classId, sectionId: chosen.sectionId };
  const res = useGetMarksSheetQuery(unit, { refetchOnMountOrArgChange: true });
  const sheet = res.currentData?.data;
  const [save, saving] = useSaveExamMarksMutation();
  const dispatch = useAppDispatch();
  const toast = useToast();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  // Narrows the rows on screen only: Save marks still sends the whole sheet.
  const [search, setSearch] = useState("");
  // A child's marks are their giver's to change for 15 minutes, or until the class is published (docs/requests.md), then only with a request the school admin accepted; the out-of is not then.
  const lock = useChangeLock(!!sheet?.students.some(isLocked));
  const confirm = useConfirmUpload();

  const draft = drafts[key];
  const keep = (next: Draft) => {
    setDrafts((all) => ({ ...all, [key]: next }));
    setFailed(null);
  };
  const choose = (next: string) => {
    setSearch("");
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set("sheet", next);
        return p;
      },
      { replace: true }
    );
  };

  const stands = (s: TeacherMarksheet) => (!s.held ? "not held yet" : drafts[keyOf(s)] ? "not saved" : `${s.marked} of ${s.children} entered`);

  // The boxes of each child, from the exam timetable; none: one box. A sheet with lines is out of what they add up to.
  const lines = sheet?.lines ?? NO_LINES;
  const lined = lines.length > 0;
  // Marks or grades: the school's rule, or the teacher's pick for this sheet.
  const [picked, setPicked] = useState<Record<string, Way>>({});
  const { way, picks, grades } = wayOf(sheet, picked[key]);
  const byGrade = way === "grades";
  const savedOf = (s: MarksSheet["students"][number]) => savedEntry(s, lines);
  const savedOutOf = sheet?.maxMarks == null ? "" : String(sheet.maxMarks);
  const outText = lined ? String(outOfLines(lines)) : (draft?.outOf ?? savedOutOf);
  const out = Number(outText);
  const outOk = outText !== "" && Number.isInteger(out) && out >= 1 && out <= 1000;
  const entryOf = (s: MarksSheet["students"][number]) => draft?.rows[s.id] ?? savedOf(s);
  const students = sheet?.students ?? [];
  const typed = lined ? [] : students.map(entryOf).filter((e) => !e.absent && e.marks !== "");
  const odd = typed.some((e) => Number.isNaN(Number(e.marks)) || !isHalfMark(Number(e.marks)));
  const over = outOk && typed.some((e) => Number(e.marks) > out);
  const editable = !!sheet?.held && sheet.canWrite;
  const outLocked = !lock.decides && (sheet?.marked ?? 0) > 0 && !(sheet?.outOfOpen && !sheet.students.some(isLocked));
  const childTarget = (id: string) => ({ kind: "marks" as const, targetId: chosen.paperId, part: id });
  const dirty = (!lined && outText !== savedOutOf) || students.some((s) => JSON.stringify(entryOf(s)) !== JSON.stringify(savedOf(s)));
  // An out-of by itself has nothing to be kept on: there must be a mark or an absence, now or before.
  const something = (sheet?.marked ?? 0) > 0 || students.some((s) => isFilled(entryOf(s)));
  const wrong = !editable
    ? null
    : lined
      ? linesProblem(lines, students.filter((s) => sendOf(s, entryOf(s), lines)).map(entryOf))
      : !outOk
        ? outText === ""
          ? "Write what the paper is out of"
          : "Out of is a whole number from 1 to 1000"
        : odd
          ? "Marks are whole or half marks"
          : over
            ? `Marks are out of ${out}`
            : null;

  function send() {
    if (!sheet || wrong) return;
    confirm.ask("these marks", () => void saveNow(), true, sheet.published);
  }

  async function saveNow() {
    if (!sheet) return;
    setFailed(null);
    try {
      const saved = await save({
        ...unit,
        maxMarks: out,
        marks: sheet.students.flatMap((s) => sendOf(s, entryOf(s), lines) ?? []),
      }).unwrap();
      // The saved sheet is put in place before the typing is let go, so the boxes never blink back to what was there.
      await dispatch(examsApi.util.upsertQueryData("getMarksSheet", unit, saved));
      lock.refresh();
      setDrafts((all) => {
        const next = { ...all };
        delete next[key];
        return next;
      });
      const average = saved.data.average === null ? "" : ` Class average ${saved.data.average}%.`;
      toast.push("success", `${saved.data.subject.name} marks of ${saved.data.label} are saved.${average}`);
    } catch (err) {
      const e = getApiError(err);
      const detail = Array.isArray(e?.details) ? (e.details as { message?: string }[])[0]?.message : undefined;
      setFailed({ key, message: detail ?? e?.message ?? "Could not save the marks. Please try again." });
    }
  }

  const problem = wrong ?? (failed?.key === key ? failed.message : null);
  const shown = students.filter((s) => matchesStudent(s, search));

  return (
    <div className="space-y-4">
      {/* Another marksheet keeps what was typed in this one; another exam or tab does not. */}
      <LeaveGuard when={(editable && dirty) || Object.keys(drafts).some((k) => k !== key)} params={["exam", "tab"]} />
      <div data-filters className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {examPicker}
        <Field id="result-sheet" label="Marksheet" quiet className="w-full sm:w-80">
          <Select id="result-sheet" value={key} onChange={choose} options={sheets.map((s) => ({ value: keyOf(s), label: `${s.label} · ${s.subject.name} · ${shortDay(s.date)} · ${stands(s)}` }))} />
        </Field>
        {!sheet?.gradeOnly && (
          <Field id="result-out-of" label="Out of" quiet className="w-24">
            <Input id="result-out-of" inputMode="numeric" disabled={!editable || outLocked || lined} value={outText} onChange={(e) => keep({ rows: draft?.rows ?? {}, outOf: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
          </Field>
        )}
        {picks && editable && (
          <Field id="result-way" label="Fill in" quiet className="w-32">
            <Select id="result-way" value={way} onChange={(v) => setPicked((all) => ({ ...all, [key]: v as Way }))} options={WAYS} />
          </Field>
        )}
        <StudentSearch value={search} onChange={setSearch} className="w-full sm:w-56" />
        {sheet && !sheet.held && <p className="pb-2.5 text-sm font-semibold text-foreground-muted">{`Marks are entered from ${weekdayDay(sheet.date)}`}</p>}
        {editable && (
          // What is wrong is said just under the button, out of the flow, so the table never moves while marks are typed.
          <div className="relative ml-auto flex items-center gap-3">
            {sheet?.published ? <Badge tone="success">Published</Badge> : <ChangeTill of={students} />}
            <Button onClick={send} disabled={!dirty || !something || !!wrong || saving.isLoading}>
              <Save className="size-4" aria-hidden />
              Save marks
            </Button>
            {problem && (
              <p role="alert" className="absolute right-0 top-full w-max max-w-xs text-right text-xs font-semibold leading-4 text-danger">
                {problem}
              </p>
            )}
          </div>
        )}
      </div>

      {(byGrade || sheet?.lines?.some((l) => l.max === null)) && <GradeKey scale={sheet?.scale} />}
      {sheet && <NotListedNote sheet={sheet} />}

      {!sheet ? (
        res.error && !res.isFetching ? (
          <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the marks."}</Card>
        ) : (
          <Skeleton className="h-64 rounded-2xl" />
        )
      ) : sheet.students.length === 0 ? (
        <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">{sheet.skipped ? `No child of ${sheet.label} takes ${sheet.subject.name}` : `No children in ${sheet.label} yet`}</Card>
      ) : shown.length === 0 ? (
        <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">No student on this marksheet matches that</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table aria-label={`Marks of ${sheet.subject.name}, ${sheet.label}`} className={`${RESULT_TABLE} min-w-[32rem]`}>
              <thead className="bg-surface-muted/50">
                <tr className="text-xs font-bold uppercase tracking-wide text-foreground-muted">
                  <th scope="col" className="w-24 px-5 py-3">Roll no.</th>
                  <th scope="col" className="px-4 py-3">Student</th>
                  {lined ? (
                    lines.map((line) => (
                      <th key={line.name} scope="col" className="w-52 px-4 py-3">
                        {line.max === null ? `${line.name} (grade)` : `${line.name} / ${line.max}`}
                        {(line.date ?? line.opens) && <span className="block normal-case text-primary-deep">{`${line.opens ? "From " : ""}${shortDay((line.opens ?? line.date)!)}`}</span>}
                      </th>
                    ))
                  ) : (
                    <th scope="col" className="w-56 px-4 py-3">{byGrade ? "Grade" : "Marks obtained"}</th>
                  )}
                  <th scope="col" className="w-28 px-4 py-3">{lined ? "Absent in all" : "Absent"}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const entry = entryOf(s);
                  const set = (next: Entry) => keep({ outOf: draft?.outOf, rows: { ...draft?.rows, [s.id]: next } });
                  const tooMany = !lined && !entry.absent && entry.marks !== "" && outOk && Number(entry.marks) > out;
                  const state = lock.stateOf(childTarget(s.id), isLocked(s));
                  const open = mayChangeNow(state);
                  return (
                    <tr key={s.id} className="transition-colors hover:bg-surface-muted/40">
                      <td className="px-5 py-2 font-semibold text-foreground">{s.rollNumber ?? "–"}</td>
                      <td className="px-4 py-2">
                        <span className="block font-semibold text-foreground">{s.name}</span>
                        <span className="block text-xs text-foreground-muted">{s.admissionNumber}</span>
                        <MarkHistory name={s.name} history={s.history} />
                        {editable && !open && <LockedActions state={state} target={childTarget(s.id)} label={`Marks of ${s.name}`} marks={{ student: s, lines, grades, byGrade, outOf: sheet.gradeOnly ? null : sheet.maxMarks }} />}
                        {savedAsOneNumber(s, lines) && <span className="block text-xs font-semibold text-foreground-muted">{`Saved as one number: ${s.marks}`}</span>}
                      </td>
                      {lined &&
                        lines.map((line, i) => (
                          <td key={line.name} className="px-4 py-2">
                            <LineBox
                              line={line}
                              grades={grades}
                              asGrade={byGrade}
                              label={`${line.name} of ${s.name}`}
                              absentLabel={`${s.name} was absent in ${line.name}`}
                              disabled={!editable || !lineOpen(s, line, open)}
                              value={entry.parts?.[i] ?? { marks: "", grade: null }}
                              onChange={(box) => set({ ...entry, parts: lines.map((_, k) => (k === i ? box : (entry.parts?.[k] ?? { marks: "", grade: null }))) })}
                            />
                          </td>
                        ))}
                      {!lined && byGrade && (
                        <td className="px-4 py-2">
                          <LineBox
                            line={{ name: "", max: null }}
                            grades={grades}
                            label={`Grade of ${s.name}`}
                            disabled={!editable || !open || entry.absent}
                            value={{ marks: entry.marks, grade: entry.grade ?? null }}
                            onChange={(box) => set({ marks: box.marks, grade: box.grade, absent: false })}
                          />
                        </td>
                      )}
                      {!lined && !byGrade && (
                      <td className="px-4 py-2">
                        <span className="flex items-center gap-2">
                          <Input
                            aria-label={`Marks of ${s.name}`}
                            inputMode="decimal"
                            className="w-24 text-right"
                            disabled={!editable || !open || entry.absent}
                            aria-invalid={tooMany || undefined}
                            value={entry.marks}
                            onChange={(e) => set({ marks: markText(e.target.value), absent: false })}
                          />
                          <span className="text-foreground-muted">{`/ ${outOk ? out : "–"}`}</span>
                          {/* The grade behind the number, while the number is the saved one. */}
                          {s.grade && entry.marks === savedOf(s).marks && !entry.absent && <span className="font-semibold text-foreground">{`Grade ${s.grade}`}</span>}
                        </span>
                      </td>
                      )}
                      <td className="px-4 py-2">
                        <input
                          type="checkbox"
                          aria-label={`${s.name} was absent`}
                          className="size-4 accent-primary"
                          disabled={!editable || !open}
                          checked={allAbsent(entry, lines)}
                          // What was typed stays while the child is ticked absent, and is there again when it is unticked.
                          onChange={(e) => set(withAbsent(entry, e.target.checked, lines))}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {confirm.dialog}
    </div>
  );
}
