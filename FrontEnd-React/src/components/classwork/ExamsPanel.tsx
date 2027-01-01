import { useState } from "react";
import { useChangeLock } from "../../hooks/useChangeLock";
import { isLocked, mayChangeNow } from "../../utils/changeRequests";
import { ChangeTill } from "../requests/ChangeTill";
import { MarkHistory } from "../requests/MarkHistory";
import { LockedActions } from "../requests/LockedActions";
import { useConfirmUpload } from "../requests/useConfirmUpload";
import { ClipboardCheck } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useMarksDraft } from "../../hooks/useMarksDraft";
import { useGetClassExamsQuery, useGetMarksSheetQuery, useSaveExamMarksMutation } from "../../redux/api/examsApi";
import { getApiError } from "../../utils/apiErrors";
import { NO_LINES, allAbsent, lineOpen, linesProblem, outOfLines, savedAsOneNumber, savedEntry, sendOf, withAbsent } from "../../utils/examMarks";
import { clock12, comeBy, durationText, examDays, isHalfMark, weekdayDay } from "../../utils/exams";
import { shortDay } from "../../utils/calendar";
import type { ClassPaper } from "../../types";
import { LineBox } from "../exams/LineBox";
import { GradeKey } from "../exams/GradeKey";
import { NotListedNote } from "../exams/NotListedNote";
import { WAYS, wayOf, type Way } from "../../utils/gradeEntry";
import { Select } from "../ui/Select";
import { STATUS_LOOK } from "../exams/look";
import { useSave } from "../classes/useSave";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";
import { useResultModal } from "../ui/ResultModal";
import { Skeleton } from "../ui/Skeleton";

const markText = (v: string) => v.replace(/[^\d.]/g, "").slice(0, 6);

/** The marks of one paper for this class: each child's marks out of the paper's, or a tick for absent; one Save. Read only for a teacher who does not write the subject. */
function MarksDialog({
  paper,
  classId,
  sectionId,
  onClose,
  onSaved,
}: {
  paper: ClassPaper;
  classId: string;
  sectionId: string | null;
  onClose: () => void;
  onSaved: (average: number | null, label: string) => void;
}) {
  const res = useGetMarksSheetQuery({ paperId: paper.id, classId, sectionId });
  const [save] = useSaveExamMarksMutation();
  const sheet = res.data?.data;
  // The boxes of each child, from the exam timetable; none: one box.
  const lines = sheet?.lines ?? NO_LINES;
  const lined = lines.length > 0;
  // Marks or grades: the school's rule, or the teacher's pick.
  const [picked, setPicked] = useState<Way | undefined>(undefined);
  const { way, picks, grades } = wayOf(sheet, picked);
  const byGrade = way === "grades";
  const [marks, setMarks] = useMarksDraft(sheet?.students, lines);
  const { busy, error, run } = useSave(() => undefined);
  const entered = lined ? [] : Object.values(marks).filter((m) => !m.absent && m.marks !== "");
  // The timetable says no marks for a paper (2026-12-31): whoever enters them first writes what it is out of, as on the Result page.
  const asksOut = !!sheet && !lined && sheet.maxMarks === null;
  const [outText, setOutText] = useState("");
  const [tried, setTried] = useState(false);
  const typedOut = Number(outText);
  const outProblem = !asksOut || (outText !== "" && typedOut >= 1 && typedOut <= 1000) ? null : outText === "" ? "Write what the paper is out of" : "Out of is a whole number from 1 to 1000";
  const max = lined ? outOfLines(lines) : asksOut ? typedOut : (sheet?.maxMarks ?? paper.maxMarks ?? 0);
  const over = !outProblem && entered.some((m) => Number(m.marks) > max);
  const odd = !over && entered.some((m) => Number.isNaN(Number(m.marks)) || !isHalfMark(Number(m.marks)));
  const changed = (sheet?.students ?? []).flatMap((s) => (marks[s.id] && sendOf(s, marks[s.id], lines) ? [marks[s.id]] : []));
  const lineProblem = lined ? linesProblem(lines, changed) : null;
  const editable = !!sheet?.canWrite;
  // A child's marks are their giver's to change for 15 minutes, or until the class is published (docs/requests.md): then changed only with a request the school admin accepted.
  const lock = useChangeLock(!!sheet?.students.some(isLocked));
  const confirm = useConfirmUpload();

  function send() {
    setTried(true);
    if (!sheet || over || odd || lineProblem || outProblem) return;
    confirm.ask("these marks", saveNow, true, sheet.published);
  }

  function saveNow() {
    if (!sheet) return;
    void run(async () => {
      const saved = (
        await save({
          paperId: paper.id,
          classId,
          sectionId,
          ...(asksOut ? { maxMarks: typedOut } : {}),
          marks: sheet.students.flatMap((s) => sendOf(s, marks[s.id] ?? savedEntry(s, lines), lines) ?? []),
        }).unwrap()
      ).data;
      lock.refresh();
      onSaved(saved.average, saved.label);
    });
  }

  return (
    <AppModal
      title={`Marks of ${paper.subject.name}`}
      icon={ClipboardCheck}
      busy={busy}
      onClose={onClose}
      footer={
        editable ? (
          <>
            <CancelButton look="secondary" onClose={onClose} disabled={busy} />
            <HeroButton variant="primary" isPending={busy} onPress={send}>
              Save marks
            </HeroButton>
          </>
        ) : (
          <HeroButton variant="primary" onPress={onClose}>
            Close
          </HeroButton>
        )
      }
    >
      {!sheet ? (
        res.error ? (
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the marks."}</p>
        ) : (
          <Skeleton className="h-40 rounded-xl" />
        )
      ) : (
        <>
          <p className="text-sm text-foreground-muted">
            {sheet.exam.name} · {weekdayDay(sheet.date)}
            {!asksOut && !sheet.gradeOnly && max > 0 && ` · Out of ${max}`}
          </p>
          {asksOut && editable && (
            <div className="space-y-1">
              <label className="flex items-center gap-2 text-sm font-semibold text-foreground-muted">
                Out of
                <Input inputMode="numeric" className="w-24" value={outText} aria-invalid={tried && outProblem ? true : undefined} onChange={(e) => setOutText(e.target.value.replace(/\D/g, "").slice(0, 4))} />
              </label>
              {tried && outProblem && <p className="text-sm font-semibold text-danger">{outProblem}</p>}
            </div>
          )}
          {picks && editable && (
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-foreground-muted">Fill in</span>
              <Select aria-label="Fill in" className="w-32" value={way} onChange={(v) => setPicked(v as Way)} options={WAYS} />
            </div>
          )}
          {(byGrade || sheet.lines?.some((l) => l.max === null)) && <GradeKey scale={sheet.scale} />}
          <NotListedNote sheet={sheet} />
          {editable && <ChangeTill of={sheet.students} />}
          <ul className="divide-y divide-border rounded-xl border border-border">
            {sheet.students.map((s) => {
              const m = marks[s.id] ?? savedEntry(s, lines);
              const target = { kind: "marks" as const, targetId: paper.id, part: s.id };
              const state = lock.stateOf(target, isLocked(s));
              const open = mayChangeNow(state);
              return (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-foreground">{s.name}</span>
                    <span className="flex flex-wrap items-center gap-2">
                      <MarkHistory name={s.name} history={s.history} />
                      {editable && !open && <LockedActions state={state} target={target} label={`Marks of ${s.name}`} marks={{ student: s, lines, grades, byGrade, outOf: sheet.gradeOnly ? null : sheet.maxMarks }} />}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center justify-end gap-3">
                    {savedAsOneNumber(s, lines) && <span className="text-xs font-semibold text-foreground-muted">{`Saved as one number: ${s.marks}`}</span>}
                    {lines.map((line, i) => (
                      <span key={line.name} className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-foreground-muted">{(line.max === null ? line.name : `${line.name} / ${line.max}`) + (line.date || line.opens ? ` (${shortDay(line.date ?? line.opens!)})` : "")}</span>
                        <LineBox
                          line={line}
                          grades={grades}
                          asGrade={byGrade}
                          label={`${line.name} of ${s.name}`}
                          absentLabel={`${s.name} was absent in ${line.name}`}
                          disabled={!editable || !lineOpen(s, line, open)}
                          value={m.parts?.[i] ?? { marks: "", grade: null }}
                          onChange={(box) => setMarks((all) => ({ ...all, [s.id]: { ...m, parts: lines.map((_, k) => (k === i ? box : (m.parts?.[k] ?? { marks: "", grade: null }))) } }))}
                        />
                      </span>
                    ))}
                    {!lined && byGrade && (
                      <LineBox
                        line={{ name: "", max: null }}
                        grades={grades}
                        label={`Grade of ${s.name}`}
                        disabled={!editable || !open || m.absent}
                        value={{ marks: m.marks, grade: m.grade ?? null }}
                        onChange={(box) => setMarks((all) => ({ ...all, [s.id]: { marks: box.marks, grade: box.grade, absent: false } }))}
                      />
                    )}
                    {!lined && !byGrade && <input
                      aria-label={`Marks of ${s.name}`}
                      inputMode="decimal"
                      disabled={!editable || !open || m.absent}
                      value={m.marks}
                      onChange={(e) => setMarks((all) => ({ ...all, [s.id]: { marks: markText(e.target.value), absent: m.absent } }))}
                      className="h-9 w-20 rounded-lg border border-border bg-surface px-2 text-right text-sm text-foreground focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15 disabled:bg-surface-muted"
                    />}
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-foreground-muted">
                      <input
                        type="checkbox"
                        aria-label={`${s.name} was absent`}
                        disabled={!editable || !open}
                        checked={allAbsent(m, lines)}
                        onChange={(e) => setMarks((all) => ({ ...all, [s.id]: withAbsent(all[s.id] ?? savedEntry(s, lines), e.target.checked, lines) }))}
                        className="size-4 accent-primary"
                      />
                      {lined ? "Absent in all" : "Absent"}
                    </label>
                  </span>
                </li>
              );
            })}
          </ul>
          {over && <p className="text-sm font-semibold text-danger">Marks are out of {max}</p>}
          {odd && <p className="text-sm font-semibold text-danger">Marks are whole or half marks</p>}
          {lineProblem && <p className="text-sm font-semibold text-danger">{lineProblem}</p>}
          <ModalError message={error?.message ?? null} />
          {confirm.dialog}
        </>
      )}
    </AppModal>
  );
}

/** What a paper says about its marks, and the button that opens them (if the caller may). */
function PaperAction({ paper, onOpen }: { paper: ClassPaper; onOpen: (paper: ClassPaper) => void }) {
  if (!paper.held) return <Badge tone="info">Coming</Badge>;
  const subject = paper.subject.name;
  return (
    <div className="flex items-center gap-2">
      {paper.marked > 0 ? <span className="text-sm text-foreground-muted">{`Marks of ${paper.marked} of ${paper.children}`}</span> : <Badge tone="warning">Marks due</Badge>}
      {paper.canWrite ? (
        <Button size="sm" variant={paper.marked > 0 ? "outline" : "primary"} aria-label={`${paper.marked > 0 ? "Change" : "Enter"} marks of ${subject}`} onClick={() => onOpen(paper)}>
          <ClipboardCheck className="size-4" aria-hidden />
          {paper.marked > 0 ? "Change marks" : "Enter marks"}
        </Button>
      ) : (
        paper.marked > 0 && (
          <Button size="sm" variant="outline" aria-label={`View marks of ${subject}`} onClick={() => onOpen(paper)}>
            View marks
          </Button>
        )
      )}
    </div>
  );
}

/**
 * A class's exams (2026-11-06, the Exams tab of its work): each exam of the year with its days and the school's hours and, under it,
 * this class's own papers in date order (the subject, the day and time, the topic, what it is out of). After a paper is held, the
 * teacher of its subject and the school **enter the marks** (a window with every child); the class teacher and other teachers of the
 * class can look. A day that became a holiday after the paper was set is said, so the school can move it. One read for the whole tab.
 */
export function ExamsPanel({ classId, sectionId }: { classId: string; sectionId: string | null }) {
  const res = useGetClassExamsQuery({ classId, sectionId });
  const [marking, setMarking] = useState<ClassPaper | null>(null);
  const result = useResultModal();
  const exams = res.data?.data.items;

  return (
    <section aria-label="Exams" className="space-y-4">
      {res.isLoading ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : !exams ? (
        <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the exams."}</Card>
      ) : exams.length === 0 ? (
        <Card className="px-5 py-8 text-center text-sm text-foreground-muted">No exam or test yet</Card>
      ) : (
        exams.map((exam) => (
          <section key={exam.id} aria-label={exam.name} className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border bg-surface-muted/50 px-4 py-3">
              <div className="min-w-0">
                <h3 className="text-section-heading">{exam.name}</h3>
                <p className="text-sm text-foreground-muted">
                  {exam.typeLabel} · {examDays(exam.startDate, exam.endDate)}
                  {exam.schoolHours && ` · School ${clock12(exam.schoolHours.start)} to ${clock12(exam.schoolHours.end)}`}
                </p>
              </div>
              <Badge tone={STATUS_LOOK[exam.status].tone}>{STATUS_LOOK[exam.status].label}</Badge>
            </div>
            {exam.papers.length === 0 ? (
              <p className="px-4 py-4 text-sm text-foreground-muted">Timetable not made yet</p>
            ) : (
              <ul className="divide-y divide-border">
                {exam.papers.map((p) => (
                  <li key={p.id} aria-label={`${p.subject.name}, ${weekdayDay(p.date)}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-foreground">
                        {p.subject.name}
                        {p.topic && <span className="ml-2 font-normal text-foreground-muted">{p.topic}</span>}
                      </p>
                      {p.chapters && <span className="block whitespace-pre-line text-sm text-foreground"><span className="text-foreground-muted">Syllabus: </span>{p.chapters}</span>}
                      <p className="text-sm text-foreground-muted">
                        {weekdayDay(p.date)} · {clock12(p.startTime)} to {clock12(p.endTime)} · {durationText(p.durationMinutes)}
                        {p.gradeOnly && " · Grade"}
                        {p.maxMarks !== null && ` · out of ${p.maxMarks}`}
                        {p.reportTime && ` · ${comeBy(p.reportTime)}`}
                      </p>
                      {p.holiday && <Badge tone="warning">Holiday: {p.holiday}</Badge>}
                    </div>
                    <PaperAction paper={p} onOpen={setMarking} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))
      )}

      {marking && (
        <MarksDialog
          paper={marking}
          classId={classId}
          sectionId={sectionId}
          onClose={() => setMarking(null)}
          onSaved={(average, label) => {
            const subject = marking.subject.name;
            setMarking(null);
            result.done("Marks saved", `${subject} marks of ${label} are saved.${average === null ? "" : ` The class average is ${average}%.`}`);
          }}
        />
      )}
      {result.modal}
    </section>
  );
}
