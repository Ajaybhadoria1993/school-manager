import { Fragment, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactElement, type Ref } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useAddPapersMutation, useSetPaperActiveMutation, useUpdatePaperMutation } from "../../redux/api/examsApi";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useCreateSubjectMutation, useGetAllotmentsQuery, useGetSubjectsQuery, useGetTeachersQuery } from "../../redux/api/timetableApi";
import type { ExamClassRef, ExamDetail, ExamPaper, TestOnDay } from "../../types";
import { PaperChaptersList } from "./PaperChaptersList";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { getApiError } from "../../utils/apiErrors";
import { shortDay, addDays, DAY_PASSED, dayPassed } from "../../utils/calendar";
import { todayInIndia } from "../../utils/students";
import { classDayDefaults, classesOfExam, clock12, comeBy, commonTime, examDates, examDays, minutesOf, sheetDate, sheetDay, sheetNotes, weekdayDay } from "../../utils/exams";
import { cn } from "../../utils/helpers";
import { MAX_PAPER_PARTS, MAX_PART_NAME, draftPartsOf, partsBody, partsProblem, partsText, totalOfDraft, type DraftPart } from "../../utils/paperParts";
import { AppModal } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { DateIconPicker } from "../ui/DateIconPicker";
import { Input, Textarea } from "../ui/Input";
import { SearchSelect } from "../ui/SearchSelect";
import { useToast } from "../ui/toast-context";
import { DateSheet, scheduleTable } from "./DateSheet";
import { InstructionsEdit } from "./InstructionsEdit";
import { LeaveGuard } from "../ui/LeaveGuard";

/** What the page above the sheet can ask of it. */
export interface ClassExamHandle {
  addSubject: () => void;
}

interface Draft {
  /** The day of the paper: the row it was opened on, changeable from the exam's first day to its last. */
  date: string;
  subjectId: string;
  startTime: string;
  endTime: string;
  marks: string;
  /** The lines the paper is split into (Written, Oral, Rhymes ...): none is one box, the marks above. */
  parts: DraftPart[];
  topic: string;
  /** The teacher who enters the marks of a paper that is no subject of the class (an oral, a practical); "" for none. */
  teacherId: string;
}

/** A row being written: a new paper (`paperId` null) or a paper of the class being changed. Nothing is sent until the Save under the table. */
interface Row {
  key: string;
  /** Opened by Add another subject: its day can only come after the days above it (2026-12-09, the user: "aage ka hi select ho, peeche ka nahi"). */
  later?: boolean;
  /** The day the row sits under: where it was opened. Changing the day in its box does not move it (typing a date would lose the box); the saved paper is under its new day. */
  at: string;
  paperId: string | null;
  draft: Draft;
  /** The draft as it was opened: a row nobody wrote in is nothing to lose. */
  was: string;
}

/** The longest topic the server keeps. */
const MAX_TOPIC = 200;
/** The most papers a class has in one exam (2026-12-24, the owner: "15 se zyada na ho"): the server says the same. */
const MAX_PAPERS = 15;
/** The round, tinted icon buttons of a row (the reference's blue pencil and red bin). */
const roundButton = "inline-flex size-8 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
const isSunday = (day: string) => new Date(`${day}T00:00:00.000Z`).getUTCDay() === 0;
/** "Fri, 6 Nov": the day as the buttons and messages say it. */
const dayLabel = (day: string) => weekdayDay(day);

/** The first thing the server said is wrong (a box's message, else the whole answer's). */
function serverMessage(err: unknown): string {
  const e = getApiError(err);
  const detail = Array.isArray(e?.details) ? (e.details as { message?: string }[]).find((d) => typeof d?.message === "string")?.message : undefined;
  return detail ?? e?.message ?? "Could not save it. Please try again.";
}

/**
 * One class's exam timetable as a date sheet (2026-11-27, the user: "upar class rahegi, wahan se select karunga, niche table form mein time table,
 * time date sab rahe, fir click karke wahan subject dun"; 2026-12-04, with a printed schedule as the reference: short rows, No., Day, Date, Subject,
 * the one time said on top): a row for every day of the exam, each paper of the class that day with its subject, marks and topic (with the chapters
 * when the subject's teacher gave them); a Time column only while the papers' times differ or a row is being written. A click on a day, or Add another
 * subject, opens a row to write (the subject, from when to when: the school's time for the class that day, the marks and the topic); as many rows as
 * wanted can be open, and the one Save under the table (2026-12-09, the user: "niche ek Save button do jisse y time table save ho jaye") sends them all.
 * A paper's pencil changes it the same way, its bin takes it off the class (a paper shared with other classes only loses this one; one of the class alone is made inactive, never deleted, and waits under the table to be brought back). The subjects are
 * read the first time a row is opened. A year that is over is only looked at.
 */
export function ClassExamTable({ exam, klass, handle, onFull }: { exam: ExamDetail; klass: ExamClassRef; /** Tells the page when no day is left for another subject. */ onFull?: (full: boolean) => void; /** "Add another subject" of the page above the sheet: opens a row at the day after the class's last paper (the exam's first day when it has none). */ handle?: Ref<ClassExamHandle> }) {
  const readOnly = useReadOnlyYear();
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const counter = useRef(0);
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [asking, setAsking] = useState<ExamPaper | null>(null);
  const [opened, setOpened] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const subjects = useGetSubjectsQuery("active", { skip: !opened });
  // What the class studies (its list of subjects): a row's subject list shows these, and a name typed that is not there offers "Add" (a practical, say).
  // The unit is its first section, or the class itself when it has none. Read with the sheet, since each subject's teacher is said beside it (2026-12-24).
  const structure = useGetStructureQuery();
  const sectionId = structure.data?.data.classes.find((c) => c.id === klass.id)?.sections[0]?.id ?? null;
  const studied = useGetAllotmentsQuery({ classId: klass.id, sectionId }, { skip: !structure.data });
  // The teachers to pick from for a paper that is no subject of the class: read when a row is first opened.
  const teachers = useGetTeachersQuery({ status: "active" }, { skip: !opened });
  const teacherOptions = (teachers.data?.data.items ?? []).map((t) => ({ value: t.id, label: t.name }));
  const [makeSubject] = useCreateSubjectMutation();
  // Subjects made from the dropdown in this session (the list is read again, but the name must show at once).
  const [made, setMade] = useState<{ id: string; name: string }[]>([]);
  const [add, adding] = useAddPapersMutation();
  const [change, changing] = useUpdatePaperMutation();
  const [switchPaper, switching] = useSetPaperActiveMutation();
  const busy = adding.isLoading || changing.isLoading;
  const papers = exam.papers.filter((p) => p.classIds.includes(klass.id));
  // The papers taken off this class: a paper is never deleted, so each waits here with its marks to be brought back.
  const takenOff = (exam.inactivePapers ?? []).filter((p) => p.classIds.includes(klass.id));
  const school = subjects.data?.data.items ?? [];
  const known = [...school, ...made.filter((m) => !school.some((s) => s.id === m.id))];
  const subjectOptions = known.sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ value: s.id, label: s.name }));
  const studiedIds = new Set((studied.data?.data.rows ?? []).filter((r) => r.subjectActive).map((r) => r.subjectId));
  /** Each subject of the class and its teacher: said beside a paper (2026-12-24, the owner: "subject ke saath uska teacher bhi dikhe"). */
  const teacherOfSubject = new Map((studied.data?.data.rows ?? []).map((r) => [r.subjectId, r.teacherName]));
  /** The teacher of a paper: the one it names (an oral, a practical), else its subject's teacher in the class. */
  const teacherNameOf = (p: ExamPaper) => p.teacher?.name ?? teacherOfSubject.get(p.subject.id) ?? null;
  const ofClass = subjectOptions.filter((o) => studiedIds.has(o.value));
  // The list is the class's subjects (every subject while the class has no list yet), plus the paper's own subject when the class does not study it.
  // A name typed that is not in it offers "Add this": a subject the school already has is just picked, a new one is made.
  // A subject is written once in an exam (2026-12-09, the owner): the ones the class already has (saved, or in another open row) are not offered again.
  const usedElsewhere = (key: string) => new Set([...papers.filter((p) => !rows.some((r) => r.paperId === p.id)).map((p) => p.subject.id), ...rows.filter((r) => r.key !== key && r.draft.subjectId !== "").map((r) => r.draft.subjectId)]);
  const listedFor = (subjectId: string, key: string) => {
    const used = usedElsewhere(key);
    const list = ofClass.length > 0 ? ofClass.concat(subjectOptions.filter((o) => o.value === subjectId && !studiedIds.has(o.value))) : subjectOptions;
    return list.filter((o) => !used.has(o.value));
  };
  // Nothing is set on a day without school: the server lists them for the days of the exam, the whole school's and this class's own.
  const holidayOf = new Map([...(exam.holidays ?? []), ...(exam.classHolidays ?? []).filter((h) => h.classId === klass.id)].map((h) => [h.date, h.name]));
  // No exam on a Sunday or a holiday (2026-12-09, the user).
  const isOffDay = (day: string) => isSunday(day) || holidayOf.has(day);
  // Nor on a day that has passed (2026-12-13): a paper already there keeps its day.
  const today = todayInIndia();

  const setDraft = (key: string, next: Partial<Draft>) => setRows((now) => now.map((r) => (r.key === key ? { ...r, draft: { ...r.draft, ...next } } : r)));
  /** One line of a paper changed, added (`at` past the end) or taken away (`next` null). */
  const setPart = (key: string, at: number, next: Partial<DraftPart> | null) =>
    setRows((now) =>
      now.map((r) => {
        if (r.key !== key) return r;
        const parts = r.draft.parts.slice();
        if (next === null) parts.splice(at, 1);
        else if (at >= parts.length) parts.push({ name: "", marks: "", grade: false, ...next });
        else parts[at] = { ...parts[at], ...next };
        return { ...r, draft: { ...r.draft, parts } };
      })
    );
  /** The marks box turns into two lines to name (a paper split in two): what was in the box becomes the first line's marks. */
  const splitInLines = (key: string) =>
    setRows((now) => now.map((r) => (r.key === key ? { ...r, draft: { ...r.draft, parts: [{ name: "", marks: r.draft.marks, grade: false }, { name: "", marks: "", grade: false }] } } : r)));
  const takeLinesOff = (key: string) => setRows((now) => now.map((r) => (r.key === key ? { ...r, draft: { ...r.draft, parts: [], marks: totalOfDraft(r.draft.parts)?.toString() ?? "" } } : r)));

  async function addSubject(key: string, text: string) {
    const wanted = text.trim().replace(/\s+/g, " ");
    if (wanted === "") return;
    const same = subjectOptions.find((o) => o.label.toLowerCase() === wanted.toLowerCase());
    if (same && usedElsewhere(key).has(same.value)) return setFailed(`${same.label} is already in this timetable: a subject is written once`);
    if (same) return setDraft(key, { subjectId: same.value });
    if (wanted.length > 40) return setFailed("Keep the subject name under 40 characters");
    try {
      const created = await makeSubject({ name: wanted }).unwrap();
      setMade((now) => [...now, { id: created.data.id, name: created.data.name }]);
      setFailed(null);
      setDraft(key, { subjectId: created.data.id });
    } catch (err) {
      setFailed(serverMessage(err));
    }
  }

  const newKey = () => `new-${++counter.current}`;
  /** A new row on `date`, with the time the class's papers have around that day (or the row just before, when it is the next one). */
  function openNew(date: string, times?: { startTime: string; endTime: string }, later = false) {
    setOpened(true);
    setFailed(null);
    const draft: Draft = { date, subjectId: "", ...(times ?? classDayDefaults(exam, papers, date)), marks: "", parts: [], topic: "", teacherId: "" };
    setRows((now) => [...now, { key: newKey(), at: date, paperId: null, later, draft, was: JSON.stringify(draft) }]);
  }
  function openPaper(p: ExamPaper) {
    setOpened(true);
    setFailed(null);
    const draft: Draft = { date: p.date, subjectId: p.subject.id, startTime: p.startTime, endTime: p.endTime, marks: p.maxMarks == null ? "" : String(p.maxMarks), parts: draftPartsOf(p.parts), topic: p.topic ?? "", teacherId: p.teacher?.id ?? "" };
    setRows((now) => (now.some((r) => r.paperId === p.id) ? now : [...now, { key: p.id, at: p.date, paperId: p.id, draft, was: JSON.stringify(draft) }]));
  }
  const discard = (key: string) => setRows((now) => now.filter((r) => r.key !== key));
  const cancelAll = () => {
    setRows([]);
    setTried(false);
    setFailed(null);
  };

  /** The next working day after the latest paper of the class, counting the rows open (the exam's first day when there is none): null when the exam's last day is passed. */
  const nextFree = () => {
    const all = [
      ...papers.filter((p) => !rows.some((r) => r.paperId === p.id)).map((p) => ({ date: p.date, startTime: p.startTime, endTime: p.endTime })),
      ...rows.filter((r) => r.draft.date !== "" && !Number.isNaN(minutesOf(r.draft.startTime)) && !Number.isNaN(minutesOf(r.draft.endTime))).map((r) => ({ date: r.draft.date, startTime: r.draft.startTime, endTime: r.draft.endTime })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    const last = all.at(-1);
    let date = last ? addDays(last.date, 1) : exam.startDate;
    if (date < today) date = today;
    while (date <= exam.endDate && isOffDay(date)) date = addDays(date, 1);
    return date > exam.endDate ? null : { date, times: last ? { startTime: last.startTime, endTime: last.endTime } : undefined };
  };
  // A class has up to MAX_PAPERS papers in an exam: the saved ones and the new rows open.
  const atMost = papers.length + rows.filter((r) => r.paperId === null).length >= MAX_PAPERS;
  const full = nextFree() === null || atMost;
  // The page's "Add another subject" button is off once the exam's last day is reached (2026-12-09, the user), or the class has all its papers.
  useEffect(() => {
    onFull?.(full);
  }, [full, onFull]);
  useImperativeHandle(handle, () => ({
    addSubject() {
      if (readOnly || atMost) return;
      const next = nextFree();
      if (next) openNew(next.date, next.times, true);
    },
  }));
  // A row that opens is brought into view (a long exam: the day after the last paper can be far down).
  const reveal = useCallback((row: HTMLElement | null) => row?.scrollIntoView?.({ block: "nearest" }), []);

  const minutesOfDraft = (d: Draft) => minutesOf(d.endTime) - minutesOf(d.startTime);
  // A day that already has a paper of the class (saved, or in another open row) cannot be picked again, and a row opened by Add another subject takes only days after the
  // ones above it (2026-12-09, the user).
  const takenDays = (key: string) => new Set([...papers.filter((p) => !rows.some((r) => r.paperId === p.id)).map((p) => p.date), ...rows.filter((r) => r.key !== key && r.draft.date !== "").map((r) => r.draft.date)]);
  const earliestFor = (key: string) => {
    const at = rows.findIndex((r) => r.key === key);
    if (at < 0 || !rows[at].later) return exam.startDate;
    const above = [...papers.filter((p) => !rows.some((r) => r.paperId === p.id)).map((p) => p.date), ...rows.slice(0, at).filter((r) => r.draft.date !== "").map((r) => r.draft.date)].sort();
    const last = above.at(-1);
    return last ? addDays(last, 1) : exam.startDate;
  };
  const problemsOf = (d: Draft, key: string) => {
    const minutes = minutesOfDraft(d);
    const original = papers.find((p) => p.id === rows.find((r) => r.key === key)?.paperId)?.date;
    const twice = d.subjectId !== "" && usedElsewhere(key).has(d.subjectId) ? subjectOptions.find((o) => o.value === d.subjectId)?.label ?? "This subject" : null;
    return {
      subject: d.subjectId === "" ? "Choose the subject" : twice ? `${twice} is already in this timetable` : undefined,
      date: d.date === "" ? "Choose the day" : d.date < exam.startDate || d.date > exam.endDate ? "The day is outside the exam" : dayPassed(d.date, today, original) ? DAY_PASSED : isSunday(d.date) ? "Sunday is a weekly off: choose another day" : holidayOf.has(d.date) ? `That day is a holiday (${holidayOf.get(d.date)})` : d.date !== original && takenDays(key).has(d.date) ? "A subject is already on that day: choose another day" : d.date < earliestFor(key) ? "Choose a day after the ones above" : undefined,
      time: Number.isNaN(minutesOf(d.startTime))
        ? "Enter the start time"
        : Number.isNaN(minutesOf(d.endTime))
          ? "Enter the end time"
          : minutes <= 0
            ? "The paper must end after it starts"
            : minutes < 5 || minutes > 600
              ? "The time is 5 minutes to 10 hours"
              : undefined,
      marks: d.parts.length === 0 && d.marks.trim() !== "" && (!Number.isInteger(Number(d.marks)) || Number(d.marks) < 1 || Number(d.marks) > 1000) ? "The marks are 1 to 1000" : undefined,
      lines: partsProblem(d.parts),
    };
  };
  const bodyOf = (d: Draft) => ({
    subjectId: d.subjectId,
    date: d.date,
    startTime: d.startTime,
    durationMinutes: minutesOfDraft(d),
    // A paper in lines is out of what they add up to (the server says the same); none sent takes the lines off.
    maxMarks: d.parts.length > 0 ? totalOfDraft(d.parts) : d.marks.trim() === "" ? null : Number(d.marks),
    parts: partsBody(d.parts),
    topic: d.topic.trim() || null,
    // A subject the class studies has its own teacher; the teacher is set on the paper only for one that is not (an oral, a practical).
    teacherId: studiedIds.has(d.subjectId) ? null : d.teacherId || null,
  });

  /** The one Save: the new rows go in one request, each changed paper in its own. What is saved leaves the open rows; what is not stays, with the reason. */
  async function saveAll() {
    if (rows.length === 0) return;
    setTried(true);
    setFailed(null);
    if (rows.some((r) => Object.values(problemsOf(r.draft, r.key)).some(Boolean))) return;
    // Class tests standing on the days saved: said once the save is done, also when a later row failed.
    const tests: TestOnDay[] = [];
    try {
      const fresh = rows.filter((r) => r.paperId === null);
      if (fresh.length > 0) {
        const made = await add({ examId: exam.id, classIds: [klass.id], papers: fresh.map((r) => bodyOf(r.draft)) }).unwrap();
        tests.push(...(made.data.testsThatDay ?? []));
        setRows((now) => now.filter((r) => r.paperId !== null));
      }
      for (const r of rows.filter((x) => x.paperId !== null)) {
        const changed = await change({ examId: exam.id, paperId: r.paperId as string, ...bodyOf(r.draft) }).unwrap();
        tests.push(...(changed.data.testsThatDay ?? []));
        setRows((now) => now.filter((x) => x.key !== r.key));
      }
      setTried(false);
      toast.push("success", `The time table of ${klass.name} is saved.`);
    } catch (err) {
      setFailed(serverMessage(err));
    }
    for (const t of tests) toast.push("info", `${t.label} has a ${t.subjectName} class test on ${shortDay(t.date)}. Its teacher is told to move it.`);
  }

  async function takeOff() {
    if (!asking) return;
    const paper = asking;
    try {
      // A paper the class shares with others only loses this class; one of this class alone is taken off (inactive: its marks stay, it can be brought back).
      if (paper.classIds.length > 1) await change({ examId: exam.id, paperId: paper.id, classIds: paper.classIds.filter((c) => c !== klass.id) }).unwrap();
      else await switchPaper({ examId: exam.id, paperId: paper.id, active: false }).unwrap();
      toast.push("success", `${paper.subject.name} is off ${klass.name}.`);
    } catch (err) {
      toast.push("error", serverMessage(err));
    }
    setAsking(null);
  }

  async function bringBack(paper: ExamPaper) {
    try {
      await switchPaper({ examId: exam.id, paperId: paper.id, active: true }).unwrap();
      toast.push("success", `${paper.subject.name} is back on ${klass.name}.`);
    } catch (err) {
      toast.push("error", serverMessage(err));
    }
  }

  const time = commonTime(papers);
  // One time for every paper is said on top; the column is there only while the times differ.
  const showTime = papers.length > 0 && !time;
  const others = classesOfExam(exam).length - 1;
  let paperNumber = 0;

  /** "Also Class 2", or in a few words when it is shared with many. */
  const alsoWith = (p: ExamPaper) => {
    const shared = p.classes.filter((c) => c.id !== klass.id);
    if (shared.length === 0) return null;
    const names = shared.map((c) => c.name).join(", ");
    const words = shared.length > 1 && shared.length === others ? "all other classes" : shared.length > 3 ? `${shared.length} other classes` : names;
    return (
      <span title={names} className="block text-xs text-foreground-muted">{`Also ${words}`}</span>
    );
  };

  const dayCells = (date: string, number: number | string) => (
    <>
      <td>{number}</td>
      <td className="whitespace-nowrap">{sheetDay(date)}</td>
      <td className="whitespace-nowrap">{sheetDate(date)}</td>
    </>
  );

  const editorRow = (row: Row, number: number | string) => {
    const draft = row.draft;
    const problems = problemsOf(draft, row.key);
    const original = papers.find((p) => p.id === row.paperId)?.date;
    const shown = (key: keyof typeof problems) => (tried ? problems[key] : undefined);
    // The row keeps the look of a saved one: the day and date as text (the date changes behind its small calendar icon), the subject in a dropdown, the marks
    // and topic in their boxes. The time is not changed here (2026-12-09, the user: "time change ki zarurat nahi"): a new paper takes the class's time.
    const lined = draft.parts.length > 0;
    const total = totalOfDraft(draft.parts);
    const tiny = "inline-flex cursor-pointer items-center gap-1 rounded-lg px-1.5 py-0.5 text-xs font-semibold text-foreground-muted transition-colors hover:bg-primary-soft/40 hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
    return (
      <Fragment key={row.key}>
      <tr ref={reveal} className="bg-primary-soft/30">
        <td>{number}</td>
        <td className="whitespace-nowrap">{draft.date ? sheetDay(draft.date) : "–"}</td>
        <td>
          <span className="flex items-center gap-1 whitespace-nowrap">
            {draft.date ? sheetDate(draft.date) : "–"}
            <DateIconPicker label="Change the day" value={draft.date} onChange={(v) => setDraft(row.key, { date: v })} min={earliestFor(row.key) > exam.endDate ? exam.endDate : earliestFor(row.key)} max={exam.endDate} invalid={!!shown("date")} unavailable={(d) => d > exam.endDate || d < earliestFor(row.key) || dayPassed(d, today, original) || isOffDay(d) || (d !== original && takenDays(row.key).has(d))} />
          </span>
          {shown("date") && <p className="mt-1 text-xs font-medium text-danger">{shown("date")}</p>}
        </td>
        <td className="space-y-1.5">
          <div className="flex items-center gap-1">
            <div className="min-w-0 flex-1">
              <SearchSelect
                id={`cell-subject-${row.key}`}
                aria-label="Subject"
                placeholder="Pick or type a subject (Maths Oral)"
                value={draft.subjectId}
                options={listedFor(draft.subjectId, row.key)}
                create={{ idle: "", typed: (t) => `Add “${t}”`, onCreate: (t) => addSubject(row.key, t), inPlace: true }}
                onChange={(v) => setDraft(row.key, { subjectId: v })}
              />
            </div>
          </div>
          {shown("subject") && <p className="text-xs font-medium text-danger">{shown("subject")}</p>}
          {shown("time") && <p className="text-xs font-medium text-danger">{shown("time")}</p>}
        </td>
        <td>
          {draft.subjectId === "" ? (
            <span className="text-foreground-muted">–</span>
          ) : studiedIds.has(draft.subjectId) ? (
            <span className="text-sm font-medium text-foreground">{teacherOfSubject.get(draft.subjectId) ?? <span className="text-foreground-muted">No teacher yet</span>}</span>
          ) : (
            <SearchSelect id={`cell-teacher-${row.key}`} aria-label="Teacher" placeholder="Who enters the marks" value={draft.teacherId} options={teacherOptions} onChange={(v) => setDraft(row.key, { teacherId: v })} />
          )}
        </td>
        {showTime && (
          <td className="whitespace-nowrap">
            {clock12(draft.startTime)} to {clock12(draft.endTime)}
          </td>
        )}
        <td className="w-24">
          {lined ? (
            <span aria-label="Marks" className="block font-semibold">{total ?? "–"}</span>
          ) : (
            <>
              <Input inputMode="numeric" aria-label="Marks" maxLength={4} placeholder="Out of" value={draft.marks} aria-invalid={shown("marks") ? true : undefined} onChange={(e) => setDraft(row.key, { marks: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
              {shown("marks") && <p className="mt-1 text-xs font-medium text-danger">{shown("marks")}</p>}
              <button type="button" className={cn(tiny, "mt-1")} title="Split this paper into lines of your own: Written, Oral, Rhymes ..." onClick={() => splitInLines(row.key)}>
                <Plus className="size-3.5" aria-hidden />
                Lines
              </button>
            </>
          )}
        </td>
        {/* The topic is written in the box it is read in; the box grows with the words, which wrap (the server keeps up to 200 letters). */}
        <td className="min-w-64">
          <Textarea aria-label="Topic" rows={1} maxLength={MAX_TOPIC} placeholder="Topic (optional)" value={draft.topic} onChange={(e) => setDraft(row.key, { topic: e.target.value })} className="field-sizing-content min-h-10 w-full resize-none [overflow-wrap:anywhere]" />
        </td>
        <td>
          <span className="flex justify-end">
            <button type="button" aria-label={row.paperId ? "Stop changing this paper" : "Discard this row"} title={row.paperId ? "Stop changing" : "Discard this row"} className={cn(roundButton, "bg-surface-muted text-foreground-muted hover:bg-border/60 hover:text-foreground")} onClick={() => discard(row.key)} disabled={busy}>
              <X className="size-4" aria-hidden />
            </button>
          </span>
        </td>
      </tr>
      {lined && (
        <tr className="bg-primary-soft/30">
          <td colSpan={showTime ? 9 : 8}>
            <div role="group" aria-label="Lines of this paper" className="space-y-2 py-1">
              <p className="text-xs text-foreground-muted">The lines of this paper: name each one yourself (Written, Oral, Rhymes ...) and say what it is out of. Tick Grade for a line that gets a grade, not marks.</p>
              {draft.parts.map((part, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <Input aria-label={`Line ${i + 1} name`} className="w-44" maxLength={MAX_PART_NAME} placeholder="Written" value={part.name} onChange={(e) => setPart(row.key, i, { name: e.target.value })} />
                  <Input aria-label={`Line ${i + 1} marks`} className="w-24" inputMode="numeric" maxLength={4} placeholder={part.grade ? "Grade" : "Out of"} disabled={part.grade} value={part.grade ? "" : part.marks} onChange={(e) => setPart(row.key, i, { marks: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
                  <label className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" className="size-4 accent-primary" aria-label={`Line ${i + 1} takes a grade only`} checked={part.grade} onChange={(e) => setPart(row.key, i, { grade: e.target.checked })} />
                    Grade only
                  </label>
                  <button type="button" aria-label={`Remove line ${i + 1}`} title="Remove this line" className={cn(roundButton, "bg-surface-muted text-foreground-muted hover:bg-border/60 hover:text-foreground")} onClick={() => setPart(row.key, i, null)}>
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-3">
                {draft.parts.length < MAX_PAPER_PARTS && (
                  <button type="button" className={tiny} onClick={() => setPart(row.key, draft.parts.length, {})}>
                    <Plus className="size-3.5" aria-hidden />
                    Add line
                  </button>
                )}
                <button type="button" className={tiny} onClick={() => takeLinesOff(row.key)}>
                  One box, no lines
                </button>
                <span className="text-sm font-semibold">Out of {total ?? "–"}</span>
              </div>
              {shown("lines") && <p className="text-xs font-medium text-danger">{shown("lines")}</p>}
            </div>
          </td>
        </tr>
      )}
      </Fragment>
    );
  };

  // Only the days that have something are rows (2026-12-09, the user: "default sare date mat do"): the days with a paper, the days a row was opened on,
  // and a day left out between the first and the last paper (not a Sunday, not a holiday), which says Gap once it is saved.
  const paperDays = papers.map((p) => p.date).sort();
  const firstPaper = paperDays[0];
  const lastPaper = paperDays.at(-1);
  const gapDays = firstPaper === undefined ? [] : examDates(firstPaper, lastPaper ?? firstPaper).filter((d) => !paperDays.includes(d) && !isOffDay(d));
  const shownDays = [...new Set([...paperDays, ...rows.map((r) => r.at), ...gapDays])].sort();

  return (
    <>
      <LeaveGuard when={rows.some((r) => JSON.stringify(r.draft) !== r.was)} params={["exam", "tab", "class"]} />
      <DateSheet
        plain
        title={`${exam.name} · ${examDays(exam.startDate, exam.endDate)}`}
        forText={klass.name}
        time={time}
        notes={sheetNotes(exam)}
        notesAction={
          readOnly ? undefined : (
            <button type="button" aria-label="Edit instructions" title="Edit instructions" className={cn(roundButton, "bg-primary-soft text-primary hover:bg-primary/15")} onClick={() => setEditingNotes(true)}>
              <Pencil className="size-4" aria-hidden />
            </button>
          )
        }
        notesEditor={editingNotes ? <InstructionsEdit exam={exam} onClose={() => setEditingNotes(false)} /> : undefined}
        footer={
          readOnly ? undefined : (
            <>
              {failed && (
                <p role="alert" className="mr-auto text-sm font-medium text-danger">
                  {failed}
                </p>
              )}
              {rows.length > 0 && (
                <Button variant="ghost" onClick={cancelAll} disabled={busy}>
                  Cancel
                </Button>
              )}
              <Button onClick={() => void saveAll()} disabled={busy || rows.length === 0}>
                Save
              </Button>
            </>
          )
        }
      >
        <div className="overflow-hidden rounded-xl border border-border">
        <table aria-label={`Timetable of ${klass.name}`} className={scheduleTable}>
          <thead>
            <tr>
              <th scope="col" className="w-12">No.</th>
              <th scope="col" className="w-28">Day</th>
              <th scope="col" className="w-36">Date</th>
              <th scope="col" className="w-60">Subject</th>
              <th scope="col" className="w-44">Teacher</th>
              {showTime && <th scope="col">Time</th>}
              <th scope="col" className="w-20">Marks</th>
              <th scope="col">Syllabus</th>
              <th scope="col" className="w-24">
                <span className="sr-only">Change</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shownDays.length === 0 && (
              <tr>
                <td colSpan={showTime ? 8 : 7} className="py-6 text-center text-foreground-muted">
                  No subject yet{readOnly ? "" : ": Add subject puts the first one"}
                </td>
              </tr>
            )}
            {shownDays.flatMap((date) => {
              const out: ReactElement[] = [];
              const shownKeys = new Set<string>();
              // The papers of the day in their order; a paper being changed is its open row, in the same place while its day is the same.
              for (const p of papers.filter((x) => x.date === date)) {
                const open = rows.find((r) => r.paperId === p.id);
                if (open) {
                  shownKeys.add(open.key);
                  out.push(editorRow(open, ++paperNumber));
                  continue;
                }
                const number = ++paperNumber;
                out.push(
                  <tr key={p.id} className="transition-colors hover:bg-surface-muted/40">
                    {dayCells(date, number)}
                    <td>
                      <span className="font-semibold">{p.subject.name}</span>
                      {alsoWith(p)}
                      {p.holiday && (
                        <span className="mt-1 block">
                          <Badge tone="warning">Holiday: {p.holiday}</Badge>
                        </span>
                      )}
                    </td>
                    <td>{teacherNameOf(p) ?? <span className="text-foreground-muted">–</span>}</td>
                    {showTime && (
                      <td className="whitespace-nowrap">
                        {clock12(p.startTime)} to {clock12(p.endTime)}
                        {!time && p.reportTime && <span className="block text-xs font-semibold text-primary-deep">{comeBy(p.reportTime)}</span>}
                      </td>
                    )}
                    <td>
                      {p.maxMarks ?? <span className="text-foreground-muted">–</span>}
                      {(p.parts?.length ?? 0) > 0 && <span className="block text-xs font-normal text-foreground-muted">{partsText(p.parts)}</span>}
                    </td>
                    {/* The topic is behind its button, so a long one never makes the row tall. */}
                    <td className="min-w-32">
                      {p.topic || p.chapters?.some((c) => c.classId === klass.id) ? (
                        <PaperChaptersList paper={p} classIds={[klass.id]} />
                      ) : (
                        <span className="text-foreground-muted">–</span>
                      )}
                    </td>
                    <td>
                      {!readOnly && (
                        <span className="flex justify-end gap-1">
                          <button type="button" aria-label={`Change ${p.subject.name}`} title="Edit" className={cn(roundButton, "bg-primary-soft text-primary hover:bg-primary/15")} onClick={() => openPaper(p)}>
                            <Pencil className="size-4" aria-hidden />
                          </button>
                          <button type="button" aria-label={`Take ${p.subject.name} off ${klass.name}`} title="Remove" className={cn(roundButton, "bg-danger-soft text-danger hover:bg-danger/15")} onClick={() => setAsking(p)}>
                            <Trash2 className="size-4" aria-hidden />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              }
              // The new rows opened on this day: numbered at once, in order (2026-12-09, the user: not a dash that turns into 3 after Save).
              for (const r of rows) if (r.at === date && !shownKeys.has(r.key)) out.push(editorRow(r, ++paperNumber));
              if (out.length > 0) return out;
              // A day with nothing on it that is shown: a gap between papers.
              return [
                <tr key={date}>
                  {dayCells(date, "–")}
                  <td colSpan={showTime ? 6 : 5}>
                    <span className="inline-flex items-center gap-2">
                      <span className="rounded-md bg-danger-soft px-2 py-0.5 text-xs font-bold text-danger">Gap</span>
                      {!readOnly && !atMost && date >= today && (
                        <button
                          type="button"
                          aria-label={`Add subject on ${dayLabel(date)}`}
                          onClick={() => openNew(date)}
                          className="inline-flex items-center gap-1.5 rounded-lg px-1.5 text-sm font-semibold text-foreground-muted transition-colors hover:bg-primary-soft/40 hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
                        >
                          <Plus className="size-4" aria-hidden />
                          Add subject
                        </button>
                      )}
                    </span>
                  </td>
                </tr>,
              ];
            })}
          </tbody>
        </table>
        </div>
        {/* A paper is never deleted (the owner, 2026-12-17): the ones taken off wait here, with their marks, to be brought back. */}
        {takenOff.length > 0 && (
          <section aria-label={`Taken off ${klass.name}`} className="mt-4 overflow-hidden rounded-xl border border-border">
            <h3 className="border-b border-border bg-surface-muted/50 px-4 py-2 text-sm font-semibold text-foreground">Taken off</h3>
            <ul className="divide-y divide-border">
              {takenOff.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
                  <span className="font-semibold text-foreground">{p.subject.name}</span>
                  <span className="text-foreground-muted">{sheetDate(p.date)}</span>
                  {p.marked > 0 && <span className="text-foreground-muted">{p.marked} marked</span>}
                  {!readOnly && (
                    <Button size="sm" variant="secondary" className="ml-auto" aria-label={`Bring ${p.subject.name} back to ${klass.name}`} onClick={() => void bringBack(p)} disabled={switching.isLoading}>
                      Bring back
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </DateSheet>

      {asking && (
        <AppModal
          title={`Take ${asking.subject.name} off ${klass.name}?`}
          icon={Trash2}
          tone="danger"
          size="sm"
          busy={switching.isLoading || changing.isLoading}
          onClose={() => setAsking(null)}
          footer={
            <>
              <HeroButton variant="secondary" onPress={() => setAsking(null)} isDisabled={switching.isLoading || changing.isLoading}>
                Cancel
              </HeroButton>
              <HeroButton variant="danger" isPending={switching.isLoading || changing.isLoading} onPress={() => void takeOff()}>
                Take off
              </HeroButton>
            </>
          }
        >
          <p className="text-sm text-foreground">
            {asking.classIds.length > 1
              ? `The other classes keep it (${asking.classes.filter((c) => c.id !== klass.id).map((c) => c.name).join(", ")}).`
              : asking.marked > 0
                ? "Its marks stay safe. You can bring it back."
                : "You can bring it back."}
          </p>
        </AppModal>
      )}
    </>
  );
}
