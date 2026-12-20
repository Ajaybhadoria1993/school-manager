import { useState, type ReactNode } from "react";
import { useChangeLock } from "../../hooks/useChangeLock";
import { mayChangeNow } from "../../utils/changeRequests";
import { LockedActions } from "../requests/LockedActions";
import { useConfirmUpload } from "../requests/useConfirmUpload";
import { useSearchParams } from "react-router";
import { Save } from "lucide-react";
import { examsApi, useGetMarksSheetQuery, useGetTeacherResultsQuery, useSaveExamMarksMutation } from "../../redux/api/examsApi";
import { useAppDispatch } from "../../redux/hooks";
import type { MarksSheet, TeacherMarksheet } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { shortDay } from "../../utils/calendar";
import { RESULT_TABLE, isHalfMark, matchesStudent, weekdayDay } from "../../utils/exams";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { StudentSearch } from "./StudentSearch";

type Entry = { marks: string; absent: boolean };
/** What the teacher has typed in one marksheet and not saved yet. */
type Draft = { outOf?: string; rows: Record<string, Entry> };

const keyOf = (s: TeacherMarksheet) => `${s.paperId}:${s.classId}:${s.sectionId ?? "none"}`;
const savedOf = (s: MarksSheet["students"][number]): Entry => ({ marks: s.marks === null ? "" : String(s.marks), absent: s.absent });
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
  // A child's marks entered are locked (docs/requests.md): changed only with a request the school admin accepted; the out-of once marks are in.
  const lock = useChangeLock(!!sheet?.students.some((s) => s.locked));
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

  const savedOutOf = sheet?.maxMarks == null ? "" : String(sheet.maxMarks);
  const outText = draft?.outOf ?? savedOutOf;
  const out = Number(outText);
  const outOk = outText !== "" && Number.isInteger(out) && out >= 1 && out <= 1000;
  const entryOf = (s: MarksSheet["students"][number]) => draft?.rows[s.id] ?? savedOf(s);
  const students = sheet?.students ?? [];
  const typed = students.map(entryOf).filter((e) => !e.absent && e.marks !== "");
  const odd = typed.some((e) => Number.isNaN(Number(e.marks)) || !isHalfMark(Number(e.marks)));
  const over = outOk && typed.some((e) => Number(e.marks) > out);
  const editable = !!sheet?.held && sheet.canWrite;
  const outLocked = !lock.decides && (sheet?.marked ?? 0) > 0;
  const childTarget = (id: string) => ({ kind: "marks" as const, targetId: chosen.paperId, part: id });
  const dirty = outText !== savedOutOf || students.some((s) => entryOf(s).marks !== savedOf(s).marks || entryOf(s).absent !== savedOf(s).absent);
  // An out-of by itself has nothing to be kept on: there must be a mark or an absence, now or before.
  const something = (sheet?.marked ?? 0) > 0 || typed.length > 0 || students.some((s) => entryOf(s).absent);
  const wrong = !editable ? null : !outOk ? (outText === "" ? "Write what the paper is out of" : "Out of is a whole number from 1 to 1000") : odd ? "Marks are whole or half marks" : over ? `Marks are out of ${out}` : null;

  function send() {
    if (!sheet || wrong) return;
    confirm.ask("these marks", () => void saveNow(), true);
  }

  async function saveNow() {
    if (!sheet) return;
    setFailed(null);
    try {
      const saved = await save({
        ...unit,
        maxMarks: out,
        marks: sheet.students.map((s) => {
          const e = entryOf(s);
          return { studentId: s.id, marks: e.absent || e.marks === "" ? null : Number(e.marks), absent: e.absent };
        }),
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
      <div data-filters className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {examPicker}
        <Field id="result-sheet" label="Marksheet" quiet className="w-full sm:w-80">
          <Select id="result-sheet" value={key} onChange={choose} options={sheets.map((s) => ({ value: keyOf(s), label: `${s.label} · ${s.subject.name} · ${shortDay(s.date)} · ${stands(s)}` }))} />
        </Field>
        <Field id="result-out-of" label="Out of" quiet className="w-24">
          <Input id="result-out-of" inputMode="numeric" disabled={!editable || outLocked} value={outText} onChange={(e) => keep({ rows: draft?.rows ?? {}, outOf: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
        </Field>
        <StudentSearch value={search} onChange={setSearch} className="w-full sm:w-56" />
        {sheet && !sheet.held && <p className="pb-2.5 text-sm font-semibold text-foreground-muted">{`Marks are entered from ${weekdayDay(sheet.date)}`}</p>}
        {editable && (
          // What is wrong is said just under the button, out of the flow, so the table never moves while marks are typed.
          <div className="relative ml-auto">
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

      {!sheet ? (
        res.error && !res.isFetching ? (
          <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the marks."}</Card>
        ) : (
          <Skeleton className="h-64 rounded-2xl" />
        )
      ) : sheet.students.length === 0 ? (
        <Card className="px-5 py-12 text-center text-sm font-semibold text-foreground-muted">{`No children in ${sheet.label} yet`}</Card>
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
                  <th scope="col" className="w-56 px-4 py-3">Marks obtained</th>
                  <th scope="col" className="w-28 px-4 py-3">Absent</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const entry = entryOf(s);
                  const set = (next: Entry) => keep({ outOf: draft?.outOf, rows: { ...draft?.rows, [s.id]: next } });
                  const tooMany = !entry.absent && entry.marks !== "" && outOk && Number(entry.marks) > out;
                  const state = lock.stateOf(childTarget(s.id), !!s.locked);
                  const open = mayChangeNow(state);
                  return (
                    <tr key={s.id} className="transition-colors hover:bg-surface-muted/40">
                      <td className="px-5 py-2 font-semibold text-foreground">{s.rollNumber ?? "–"}</td>
                      <td className="px-4 py-2">
                        <span className="block font-semibold text-foreground">{s.name}</span>
                        <span className="block text-xs text-foreground-muted">{s.admissionNumber}</span>
                        {editable && !open && <LockedActions state={state} target={childTarget(s.id)} label={`Marks of ${s.name}`} />}
                      </td>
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
                      <td className="px-4 py-2">
                        <input
                          type="checkbox"
                          aria-label={`${s.name} was absent`}
                          className="size-4 accent-primary"
                          disabled={!editable || !open}
                          checked={entry.absent}
                          onChange={(e) => set({ marks: "", absent: e.target.checked })}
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
