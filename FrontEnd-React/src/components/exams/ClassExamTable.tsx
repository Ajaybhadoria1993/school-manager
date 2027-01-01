import { Fragment, useCallback, useRef, useState, type ReactElement } from "react";
import { Clock3, Copy, Eye, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useAddPapersMutation, useSetPaperActiveMutation, useUpdatePaperMutation } from "../../redux/api/examsApi";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useCreateSubjectMutation, useGetAllotmentsQuery, useGetSubjectsQuery, useGetTeachersQuery } from "../../redux/api/timetableApi";
import type { ExamClassRef, ExamDetail, ExamPaper, TestOnDay } from "../../types";
import { SyllabusWords } from "./Syllabus";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { getApiError } from "../../utils/apiErrors";
import { shortDay, addDays, DAY_PASSED, dayPassed } from "../../utils/calendar";
import { todayInIndia } from "../../utils/students";
import type { PreviewPaper } from "../../utils/examPreview";
import { classesOfExam, classTiming, clock12, comeBy, examDates, examDays, minutesOf, ownTiming, sheetDate, sheetDay, sheetNotes, timeWords, weekdayDay } from "../../utils/exams";
import { copyOf } from "../../utils/copyTimetable";
import { cn } from "../../utils/helpers";
import { metBy, sittingsOf, timeRange, whenText, type Sitting } from "../../utils/sittings";
import { MAX_PAPER_PARTS, MAX_PART_NAME, draftPartsOf, marksBody, marksProblem, otherDaysOf, outOfText, overTotal, partsText, restAt, restOf, withPart, withoutPart, type DraftPart, onlyGrade, totalText } from "../../utils/paperParts";
import { ConfirmModal } from "../classes/ConfirmModal";
import { AppModal } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { DateIconPicker } from "../ui/DateIconPicker";
import { Input, Textarea } from "../ui/Input";
import { SearchSelect } from "../ui/SearchSelect";
import { useToast } from "../ui/toast-context";
import { DateSheet, scheduleTable } from "./DateSheet";
import { ExamPreview } from "./ExamPreview";
import { CopyTimetableDialog } from "./CopyTimetableDialog";
import { ExamTimeDialog } from "./ExamTimeDialog";
import { PartTimeDialog } from "./PartTimeDialog";
import { InstructionsEdit } from "./InstructionsEdit";
import { LeaveGuard } from "../ui/LeaveGuard";

interface Draft {
  /** The day of the paper: the row it was opened on, changeable from the exam's first day to its last. */
  date: string;
  subjectId: string;
  /** What the paper is out of, as it is typed; "" when whoever enters the marks says it. */
  marks: string;
  /** Given as a grade, not in marks (2027-01-01, the owner): the subject, or the first of its parts; each of the others has its own choice. */
  byGrade: boolean;
  /** What the marks are split into (Written, Oral): none is one box. */
  parts: DraftPart[];
  /** The syllabus of the paper, in the school's words. */
  topic: string;
  /** The teacher who enters the marks of a paper that is no subject of the class (an oral, a practical); "" for none. */
  teacherId: string;
}

/** A row being written: a new paper (`paperId` null) or a paper of the class being changed. Nothing is sent until the Save under the table. */
interface Row {
  key: string;
  /** Opened by Add another subject: its day can only come after the days above it (2026-12-09, the user: "aage ka hi select ho, peeche ka nahi"). */
  later?: boolean;
  /** The day the row sits under: it moves with the day picked, so the rows always read in the order of their dates (2026-12-31). */
  at: string;
  paperId: string | null;
  draft: Draft;
  /** The draft as it was opened: a row nobody wrote in is nothing to lose. */
  was: string;
}

/** The longest syllabus the server keeps. */
const MAX_TOPIC = 500;
/** The most papers a class has in one exam (2026-12-24, the owner: "15 se zyada na ho"): the server says the same. */
const MAX_PAPERS = 15;
/** The round, tinted icon buttons of a row (the reference's blue pencil and red bin). */
const roundButton = "inline-flex size-8 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
const isSunday = (day: string) => new Date(`${day}T00:00:00.000Z`).getUTCDay() === 0;
/** "Fri, 6 Nov": the day as the buttons and messages say it. */
const dayLabel = (day: string) => weekdayDay(day);

/** One of two: the subject is given in marks or as a grade. */
function MarksOrGrade({ byGrade, disabled, onChange, label = "Given in", inBox = false }: { byGrade: boolean; disabled: boolean; onChange: (byGrade: boolean) => void; label?: string; /** Inside a part's box, which has the border. */ inBox?: boolean }) {
  return (
    <span role="group" aria-label={label} className={cn("inline-flex shrink-0 items-center", inBox ? "h-full border-l border-border p-1.5" : "h-10 rounded-xl border border-border bg-surface p-1")}>
      {[false, true].map((grade) => (
        <button
          key={String(grade)}
          type="button"
          aria-pressed={byGrade === grade}
          disabled={disabled}
          onClick={() => byGrade !== grade && onChange(grade)}
          className={cn(
            "h-full cursor-pointer rounded-lg font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed",
            inBox ? "px-2 text-xs" : "px-2.5 text-sm",
            byGrade === grade ? "bg-primary text-primary-foreground" : "text-foreground-muted hover:text-foreground disabled:opacity-50"
          )}
        >
          {grade ? "Grade" : "Marks"}
        </button>
      ))}
    </span>
  );
}

/** The first thing the server said is wrong (a box's message, else the whole answer's). */
function serverMessage(err: unknown): string {
  const e = getApiError(err);
  const detail = Array.isArray(e?.details) ? (e.details as { message?: string }[]).find((d) => typeof d?.message === "string")?.message : undefined;
  return detail ?? e?.message ?? "Could not save it. Please try again.";
}

/**
 * One class's exam timetable as a date sheet (2026-11-27, the user: "upar class rahegi, wahan se select karunga, niche table form mein time table,
 * time date sab rahe, fir click karke wahan subject dun"; 2026-12-04, with a printed schedule as the reference: short rows, No., Day, Date, Subject,
 * the one time said on top, changed there for all the classes or this one (2027-01-01), beside Preview): a row for every day of the exam, each paper of the class that day with its subject, its teacher in
 * brackets beside it, and its syllabus and what it is out of, split into parts when the school wants (2027-01-01, the owner: English of 100, Oral 30, so Written is 70); a Time column only while the papers' times differ or a row is being written. A click on a day, or Add another
 * subject, opens a row to write (the subject and the syllabus, at the class's time); as many rows as
 * wanted can be open, and the one Save under the table (2026-12-09, the user: "niche ek Save button do jisse y time table save ho jaye") sends them all.
 * A paper's pencil changes it the same way, its bin takes it off the class (a paper shared with other classes only loses this one; one of the class alone is made inactive, never deleted, and waits under the table to be brought back). The subjects are
 * read the first time a row is opened. A year that is over is only looked at, and so is an exam, or a paper, that is over (2026-12-31).
 */
export function ClassExamTable({ exam, klass }: { exam: ExamDetail; klass: ExamClassRef }) {
  const pastYear = useReadOnlyYear();
  // An exam that is over is only read, by the admin too (2026-12-31, the owner).
  const readOnly = pastYear || !!exam.closed;
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const counter = useRef(0);
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [asking, setAsking] = useState<ExamPaper | null>(null);
  // The open row whose cross was clicked: it goes only after a yes (2026-12-31, the owner).
  const [removing, setRemoving] = useState<Row | null>(null);
  const [opened, setOpened] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [copying, setCopying] = useState(false);
  // The part whose time is being set: its row and its place in the split.
  const [partTime, setPartTime] = useState<{ key: string; at: number } | null>(null);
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
  /** When the class writes: a new paper takes it; the saved ones moved with it when it was set. */
  const timing = classTiming(exam, klass.id);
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
    // A subject of the class says its teacher in the box itself (2026-12-31, the owner): "Dance (Esha Saxena)"; with no teacher, only its name.
    return list.filter((o) => !used.has(o.value)).map((o) => (studiedIds.has(o.value) && teacherOfSubject.get(o.value) ? { ...o, name: o.label, label: `${o.label} (${teacherOfSubject.get(o.value)})` } : o));
  };
  // Nothing is set on a day without school: the server lists them for the days of the exam, the whole school's and this class's own.
  const holidayOf = new Map([...(exam.holidays ?? []), ...(exam.classHolidays ?? []).filter((h) => h.classId === klass.id)].map((h) => [h.date, h.name]));
  // No exam on a Sunday or a holiday (2026-12-09, the user).
  const isOffDay = (day: string) => isSunday(day) || holidayOf.has(day);
  // Why those days cannot be picked, said under the calendar (2026-12-31, the owner: "reason bata kar"): "School off: 3 Jan (Sunday), 26 Jan (Republic Day)".
  const offDays: string[] = [];
  for (let day = exam.startDate; day <= exam.endDate; day = addDays(day, 1)) if (isOffDay(day)) offDays.push(`${shortDay(day)} (${holidayOf.get(day) ?? "Sunday"})`);
  const offNote = offDays.length > 0 ? `School off, no exam: ${offDays.slice(0, 8).join(", ")}${offDays.length > 8 ? ` and ${offDays.length - 8} more` : ""}` : undefined;
  // Nor on a day that has passed (2026-12-13): a paper already there keeps its day.
  const today = todayInIndia();

  const setDraft = (key: string, next: Partial<Draft>) => setRows((now) => now.map((r) => (r.key === key ? { ...r, draft: { ...r.draft, ...next } } : r)));
  /** The day picked for a row: the row goes to its place among the dates. */
  const setDay = (key: string, date: string) => setRows((now) => now.map((r) => (r.key === key ? { ...r, at: date || r.at, draft: { ...r.draft, date } } : r)));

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
  function openNew(date: string, later = false) {
    setOpened(true);
    setFailed(null);
    // Most papers of an exam are out of the same: the one before says it, and it is typed over when this one is not.
    const written = [...[...papers].sort((a, b) => a.date.localeCompare(b.date)).filter((p) => !p.gradeOnly).map((p) => String(p.maxMarks ?? "")), ...rows.filter((r) => !r.draft.byGrade).map((r) => r.draft.marks)];
    const draft: Draft = { date, subjectId: "", marks: written.at(-1) ?? "", byGrade: false, parts: [], topic: "", teacherId: "" };
    setRows((now) => [...now, { key: newKey(), at: date, paperId: null, later, draft, was: JSON.stringify(draft) }]);
  }
  const marksOf = (p?: ExamPaper) => {
    const parts = draftPartsOf(p?.parts);
    return { marks: p?.maxMarks == null ? "" : String(p.maxMarks), byGrade: parts.length > 0 ? parts[0].grade : !!p?.gradeOnly, parts };
  };
  function openPaper(p: ExamPaper) {
    setOpened(true);
    setFailed(null);
    const draft: Draft = { date: p.date, subjectId: p.subject.id, ...marksOf(p), topic: p.topic ?? "", teacherId: p.teacher?.id ?? "" };
    setRows((now) => (now.some((r) => r.paperId === p.id) ? now : [...now, { key: p.id, at: p.date, paperId: p.id, draft, was: JSON.stringify(draft) }]));
  }
  /** The hours of a row's paper: a saved one keeps its own, a new one takes the class's. */
  const hoursOf = (row: Row) => {
    const { startTime, endTime } = papers.find((p) => p.id === row.paperId) ?? timing;
    return { startTime, endTime };
  };
  const subjectNameOf = (id: string) => papers.find((p) => p.subject.id === id)?.subject.name ?? subjectOptions.find((o) => o.value === id)?.label ?? "This subject";
  const sittingsOfRow = (row: Row): Sitting[] => {
    const { date, subjectId, parts } = row.draft;
    const hours = hoursOf(row);
    const label = subjectNameOf(subjectId);
    if (date === "") return [];
    return [
      { owner: row.key, part: -1, label, date, ...hours },
      ...parts.flatMap((p, part): Sitting[] => ((p.date && p.date !== date) || p.startTime ? [{ owner: row.key, part, label: `${label} (${p.name || "part"})`, date: p.date || date, startTime: p.startTime || hours.startTime, endTime: p.endTime || hours.endTime }] : [])),
    ];
  };
  /** Everything the class sits for, as it stands on the page: the saved papers and the open rows, with each oral and practical held apart. */
  const sittings: Sitting[] = [
    ...papers
      .filter((p) => !rows.some((r) => r.paperId === p.id))
      .flatMap((p): Sitting[] => [
        { owner: p.id, part: -1, label: p.subject.name, date: p.date, startTime: p.startTime, endTime: p.endTime },
        ...sittingsOf(p).map((x, part) => ({ owner: p.id, part, label: `${p.subject.name} (${x.name})`, date: x.date, startTime: x.startTime, endTime: x.endTime })),
      ]),
    ...rows.flatMap(sittingsOfRow),
  ];
  /** An oral or a practical of another paper is on at the exam's time that day, so there is no paper then. */
  const partOn = (date: string, owner: string, hours: { startTime: string; endTime: string } = timing) => metBy({ owner, part: -1, label: "", date, ...hours }, sittings);
  /** What is wrong with the times of a row: said at once, not only after Save. */
  const clashOf = (row: Row) => {
    const mine = sittingsOfRow(row);
    const paper = mine[0] && metBy(mine[0], sittings);
    const part = mine.slice(1).map((s) => ({ s, met: metBy(s, sittings) })).find((x) => x.met);
    return {
      paper: paper ? `${whenText(paper)} Choose another day, or change its time.` : undefined,
      part: part ? `${whenText(part.met!)} Change the time or day of ${row.draft.parts[part.s.part].name || "this part"}.` : undefined,
    };
  };
  const discard = (key: string) => setRows((now) => now.filter((r) => r.key !== key));
  /** The cross of an open row asks first; an empty new row, or a saved paper nobody changed, just goes (nothing is lost). */
  const askDiscard = (row: Row) => {
    const nothing = row.paperId ? JSON.stringify(row.draft) === row.was : row.draft.subjectId === "" && row.draft.topic.trim() === "" && row.draft.parts.length === 0;
    if (nothing) discard(row.key);
    else setRemoving(row);
  };
  const cancelAll = () => {
    setRows([]);
    setTried(false);
    setFailed(null);
  };

  /** The next working day after the latest paper of the class, counting the rows open (the exam's first day when there is none): null when the exam's last day is passed. */
  const nextFree = () => {
    const last = [...papers.filter((p) => !rows.some((r) => r.paperId === p.id)).map((p) => p.date), ...rows.map((r) => r.draft.date).filter((d) => d !== "")].sort().at(-1);
    let date = last ? addDays(last, 1) : exam.startDate;
    if (date < today) date = today;
    while (date <= exam.endDate && (isOffDay(date) || partOn(date, ""))) date = addDays(date, 1);
    return date > exam.endDate ? null : date;
  };
  // A class has up to MAX_PAPERS papers in an exam: the saved ones and the new rows open.
  const atMost = papers.length + rows.filter((r) => r.paperId === null).length >= MAX_PAPERS;
  // Add another subject opens a row at the day after the class's last paper (the exam's first day when it has none); it is off once the exam's last day
  // is reached (2026-12-09, the user), or the class has all its papers.
  const next = atMost ? null : nextFree();
  // A row that opens is brought into view (a long exam: the day after the last paper can be far down).
  const reveal = useCallback((row: HTMLElement | null) => row?.scrollIntoView?.({ block: "nearest" }), []);

  // A day that already has a paper of the class (saved, or in another open row) cannot be picked again, and a row opened by Add another subject takes only days after the
  // ones above it (2026-12-09, the user): the ones opened before it that are on an earlier day, so a row above moved to a later day does not shut this one out.
  const takenDays = (key: string) => new Set([...papers.filter((p) => !rows.some((r) => r.paperId === p.id)).map((p) => p.date), ...rows.filter((r) => r.key !== key && r.draft.date !== "").map((r) => r.draft.date)]);
  const earliestFor = (key: string) => {
    const at = rows.findIndex((r) => r.key === key);
    if (at < 0 || !rows[at].later) return exam.startDate;
    const own = rows[at].draft.date;
    const above = [...papers.filter((p) => !rows.some((r) => r.paperId === p.id)).map((p) => p.date), ...rows.slice(0, at).map((r) => r.draft.date)].filter((d) => d !== "" && (own === "" || d < own)).sort();
    const last = above.at(-1);
    return last ? addDays(last, 1) : exam.startDate;
  };
  // The other classes of the exam that have a timetable: one of them can be copied into this one (2027-01-01, the owner).
  const toCopy = classesOfExam(exam).flatMap((c) => {
    const count = c.id === klass.id ? 0 : exam.papers.filter((p) => p.classIds.includes(c.id)).length;
    return count > 0 ? [{ ...c, papers: count }] : [];
  });
  /** That class's papers as open rows, in this class's own time: nothing is saved until Save. */
  function copyFrom(classId: string) {
    const from = toCopy.find((c) => c.id === classId)?.name ?? "the class";
    const days = takenDays("");
    const copy = copyOf(
      exam.papers.filter((p) => p.classIds.includes(classId)),
      { studied: studiedIds, have: usedElsewhere(""), room: MAX_PAPERS - papers.length - rows.filter((r) => r.paperId === null).length, shut: (d) => days.has(d) || isOffDay(d) || dayPassed(d, today) }
    );
    const fresh = copy.rows.map(({ paper, date }): Row => {
      const draft: Draft = { date, subjectId: paper.subject.id, ...marksOf(paper), topic: "", teacherId: paper.teacher?.id ?? "" };
      // Never the same as it was opened: leaving the page asks, as these rows are not saved.
      return { key: newKey(), at: paper.date, paperId: null, draft, was: "" };
    });
    setOpened(true);
    setFailed(null);
    // A day left empty is said at once.
    setTried(fresh.some((r) => r.draft.date === ""));
    setRows((now) => [...now, ...fresh]);
    const left = [copy.notStudied.length > 0 ? `${klass.name} does not study ${copy.notStudied.join(", ")}.` : "", copy.noRoom.length > 0 ? `No room for ${copy.noRoom.join(", ")}: a class has up to ${MAX_PAPERS} subjects.` : ""].filter(Boolean).join(" ");
    if (fresh.length > 0) toast.push("success", `${fresh.length} ${fresh.length === 1 ? "subject" : "subjects"} copied from ${from}. Check and Save.`);
    if (left || fresh.length === 0) toast.push("info", left || `${klass.name} already has every subject of ${from}.`);
  }
  const problemsOf = (d: Draft, key: string) => {
    const original = papers.find((p) => p.id === rows.find((r) => r.key === key)?.paperId)?.date;
    const twice = d.subjectId !== "" && usedElsewhere(key).has(d.subjectId) ? subjectOptions.find((o) => o.value === d.subjectId)?.label ?? "This subject" : null;
    return {
      subject: d.subjectId === "" ? "Choose the subject" : twice ? `${twice} is already in this timetable` : undefined,
      date: d.date === "" ? "Choose the day" : d.date < exam.startDate || d.date > exam.endDate ? "The day is outside the exam" : dayPassed(d.date, today, original) ? DAY_PASSED : isSunday(d.date) ? "Sunday is a weekly off: choose another day" : holidayOf.has(d.date) ? `School is off that day (${holidayOf.get(d.date)}): choose another day` : d.date !== original && takenDays(key).has(d.date) ? "A subject is already on that day: choose another day" : undefined,
      marks: d.byGrade && d.parts.length === 0 ? undefined : marksProblem(d.marks, d.parts),
    };
  };
  const sizeBody = (d: Pick<Draft, "marks" | "byGrade" | "parts">) => (d.byGrade && d.parts.length === 0 ? { parts: [] } : marksBody(d.marks, d.parts));
  const sameMarks = (d: Draft, was?: ExamPaper) => !!was && JSON.stringify(sizeBody(d)) === JSON.stringify(sizeBody(marksOf(was)));
  const bodyOf = (d: Draft, was?: ExamPaper) => ({
    subjectId: d.subjectId,
    date: d.date,
    topic: d.topic.trim() || null,
    // Left out when they are not changed.
    ...(sameMarks(d, was) ? {} : sizeBody(d)),
    // Marks or a grade is said once for each paper; with marks already in, it stays as it is.
    ...(was && was.marked > 0 ? {} : { gradeOnly: onlyGrade(d.byGrade, d.parts) }),
    // A subject the class studies has its own teacher; the teacher is set on the paper only for one that is not (an oral, a practical).
    teacherId: studiedIds.has(d.subjectId) ? null : d.teacherId || null,
  });

  /** The one Save: each changed paper goes in its own request, then the new rows in one. What is saved leaves the open rows; what is not stays, with the reason. */
  async function saveAll() {
    if (rows.length === 0) return;
    setTried(true);
    setFailed(null);
    if (rows.some((r) => [...Object.values(problemsOf(r.draft, r.key)), ...Object.values(clashOf(r))].some(Boolean))) return;
    // Class tests standing on the days saved: said once the save is done, also when a later row failed.
    const tests: TestOnDay[] = [];
    try {
      // The changed papers first: a new one may take the day or the hour one of them leaves.
      for (const r of rows.filter((x) => x.paperId !== null)) {
        const was = papers.find((p) => p.id === r.paperId);
        // Of a paper whose own day has passed only the days of its parts are sent.
        const body = was?.closed ? marksBody(r.draft.marks, r.draft.parts) : bodyOf(r.draft, was);
        const changed = await change({ examId: exam.id, paperId: r.paperId as string, ...body }).unwrap();
        tests.push(...(changed.data.testsThatDay ?? []));
        setRows((now) => now.filter((x) => x.key !== r.key));
      }
      const fresh = rows.filter((r) => r.paperId === null);
      if (fresh.length > 0) {
        const made = await add({ examId: exam.id, classIds: [klass.id], papers: fresh.map((r) => ({ ...bodyOf(r.draft), startTime: timing.startTime, durationMinutes: minutesOf(timing.endTime) - minutesOf(timing.startTime) })) }).unwrap();
        tests.push(...(made.data.testsThatDay ?? []));
        setRows((now) => now.filter((r) => r.paperId !== null));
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

  // The class's time is said on top; the column is there only while a paper is at another one (written before the time was changed, an oral at its own time).
  const showTime = papers.flatMap((p) => [p, ...sittingsOf(p)]).some((p) => p.startTime !== timing.startTime || p.endTime !== timing.endTime);
  /** What Preview shows of this class: the saved papers, with the open rows as they are now. */
  const previewPapers = (): PreviewPaper[] => [
    ...papers.filter((p) => !rows.some((r) => r.paperId === p.id)),
    ...rows.flatMap((r): PreviewPaper[] => {
      const { date, subjectId, topic, marks, byGrade, parts } = r.draft;
      const was = papers.find((p) => p.id === r.paperId);
      const name = was?.subject.id === subjectId ? was.subject.name : subjectOptions.find((o) => o.value === subjectId)?.label;
      if (!name || date === "") return [];
      const split = parts.length === 0 || marksProblem(marks, parts) ? [] : marksBody(marks, parts).parts;
      const gradeOnly = onlyGrade(byGrade, parts);
      const outOf = gradeOnly ? "" : totalText(marks, parts);
      const { startTime, endTime } = was ?? timing;
      return [{ id: r.key, classIds: [klass.id], date, subject: { id: subjectId, name }, topic, chapters: was?.chapters, parts: split, maxMarks: outOf === "" ? null : Number(outOf), gradeOnly, startTime, endTime }];
    }),
  ];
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

  // The server keeps the parts of a paper that has marks: changing them would move marks already given.
  const marksHeld = (row: Row) => papers.some((p) => p.id === row.paperId && (p.marked > 0 || !!p.closed));
  /** A paper whose own day has passed is open only for its oral or practical that is still to come. */
  const isOver = (row: Row) => !!papers.find((p) => p.id === row.paperId)?.closed;
  const stillToCome = (p: ExamPaper) => otherDaysOf(p.parts).some((x) => x.date >= today);
  const marksWrong = ({ draft }: Row) => draft.byGrade && draft.parts.length === 0 ? undefined : overTotal(draft.marks, draft.parts) ?? (tried ? marksProblem(draft.marks, draft.parts) : undefined);
  const digits = (text: string) => text.replace(/\D/g, "").slice(0, 4);

  /** Marks or Grade: the parts take it too (one that has been held stays as it was), and each can then be changed in its own box. */
  const giveIn = (row: Row, byGrade: boolean) => {
    const held = otherDaysOf(papers.find((p) => p.id === row.paperId)?.parts).filter((x) => x.date < today).map((x) => x.name);
    setDraft(row.key, { byGrade, parts: row.draft.parts.map((p) => (held.includes(p.name) ? p : { ...p, grade: byGrade })) });
  };

  /** Given in marks or as a grade (2027-01-01, the owner), what it is out of, and beside it the button that splits it. */
  const marksCell = (row: Row) => {
    const { marks, byGrade, parts } = row.draft;
    const problem = marksWrong(row);
    return (
      <td>
        <span className="flex items-center gap-2">
          <MarksOrGrade byGrade={byGrade} disabled={marksHeld(row)} onChange={(v) => giveIn(row, v)} />
          {!byGrade && (
            <Input aria-label="Marks" inputMode="numeric" placeholder="Marks" className="w-18" value={marks} disabled={isOver(row) || (parts.length > 0 && marksHeld(row))} aria-invalid={problem ? true : undefined} onChange={(e) => setDraft(row.key, { marks: digits(e.target.value) })} />
          )}
          {parts.length < MAX_PAPER_PARTS && !marksHeld(row) && (
            <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => setDraft(row.key, { parts: withPart(parts, byGrade) })}>
              <Plus className="size-4" aria-hidden />
              {parts.length === 0 ? "Oral / Practical" : "Add more"}
            </Button>
          )}
        </span>
        {parts.length === 0 && problem && <p className="mt-1 text-xs font-medium text-danger">{problem}</p>}
      </td>
    );
  };

  /**
   * The second line of a row, each thing under its own column so that the first line stays one line (2027-01-01, the owner: "iska ui ux sahi karo", "align karo proper"):
   * under the subject, for one the class does not study, who enters its marks; under the marks, their split: Written 60 + Oral 30 + Practical 10.
   */
  const moreRow = (row: Row) => {
    const { key, draft } = row;
    const asksTeacher = draft.subjectId !== "" && !studiedIds.has(draft.subjectId);
    if (!asksTeacher && draft.parts.length === 0) return null;
    return (
      <tr className="bg-primary-soft/30">
        <td colSpan={3} className="border-t-0! pt-0!" />
        <td className="border-t-0! pt-0! align-top">
          {asksTeacher && (
            <span className="relative block">
              <SearchSelect id={`cell-teacher-${key}`} aria-label="Teacher" placeholder="Who enters the marks" inputClassName="pl-20" disabled={isOver(row)} value={draft.teacherId} options={teacherOptions} onChange={(v) => setDraft(key, { teacherId: v })} />
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-xs font-semibold text-foreground-muted">Teacher</span>
            </span>
          )}
        </td>
        {showTime && <td className="border-t-0! pt-0!" />}
        <td colSpan={3} className="border-t-0! pt-0! align-top">{draft.parts.length > 0 && splitOfMarks(row)}</td>
      </tr>
    );
  };

  /** The first part takes what the others leave, so they always come to the total; each of the others is in marks or a grade (the owner: "written marks ho, oral grade ho"). */
  const splitOfMarks = (row: Row) => {
    const { key, draft: { marks, parts } } = row;
    const held = marksHeld(row);
    const savedDays = otherDaysOf(papers.find((p) => p.id === row.paperId)?.parts);
    const rest = restAt(parts);
    const problem = marksWrong(row);
    const clash = clashOf(row).part;
    const setPart = (at: number, next: Partial<DraftPart>) => setDraft(key, { parts: parts.map((p, i) => (i === at ? { ...p, ...next } : p)) });
    const bare = "h-full bg-transparent text-sm text-foreground placeholder:text-foreground-muted focus:outline-none disabled:opacity-60";
    const amount = "flex h-full w-12 items-center justify-center border-l border-border text-center font-semibold";
    return (
      <>
        <div role="group" aria-label="Split of the marks" className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
          {parts.map((p, i) => {
            const savedDay = savedDays.find((x) => x.name === p.name)?.date;
            // One that has been held stays as it is, like a paper that is over.
            const done = !!savedDay && savedDay < today;
            return (
            <Fragment key={i}>
              {i > 0 && <span className="text-foreground-muted" aria-hidden>+</span>}
              <span className="inline-flex h-10 items-center overflow-hidden rounded-xl border border-border bg-surface focus-within:border-primary! focus-within:ring-4 focus-within:ring-primary/15">
                <input aria-label={`Part ${i + 1}`} placeholder="Name" className={cn(bare, "field-sizing-content w-auto min-w-16 max-w-40 px-3")} maxLength={MAX_PART_NAME} value={p.name} disabled={held || done} onChange={(e) => setPart(i, { name: e.target.value })} />
                {i > 0 && <MarksOrGrade inBox label={`${p.name || `Part ${i + 1}`} is given in`} byGrade={p.grade} disabled={held || done} onChange={(grade) => setPart(i, { grade })} />}
                {p.grade ? i === 0 && (
                  <span className={cn(amount, "bg-surface-muted font-normal text-foreground-muted")}>Grade</span>
                ) : i === rest ? (
                  <output aria-label={`Marks of ${p.name || "part 1"}`} title="What is left of the total" className={cn(amount, "bg-surface-muted")}>
                    {Math.max(0, restOf(marks, parts) ?? 0) || "–"}
                  </output>
                ) : (
                  <input aria-label={`Marks of ${p.name || `part ${i + 1}`}`} inputMode="numeric" placeholder="0" className={cn(bare, amount)} value={p.marks} disabled={held || done} onChange={(e) => setPart(i, { marks: digits(e.target.value) })} />
                )}
                {/* Held on another day (2027-01-01, the owner: "written aaj hai, practical kisi aur din"): the day is picked here; the paper's own day puts it back. */}
                {i > 0 && (
                  <span className="flex h-full items-center border-l border-border px-0.5">
                    <DateIconPicker label={`Day of ${p.name || `part ${i + 1}`}`} text={p.date && p.date !== row.draft.date ? shortDay(p.date) : "Same day"} value={p.date || row.draft.date} onChange={(v) => setPart(i, { date: v === row.draft.date ? "" : v })} min={exam.startDate} max={exam.endDate} note={offNote} disabled={done} unavailable={(d) => d < exam.startDate || d > exam.endDate || dayPassed(d, today, savedDay) || isOffDay(d)} />
                    <button type="button" aria-label={`Time of ${p.name || `part ${i + 1}`}`} title="Time" disabled={done} className="inline-flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-semibold text-foreground-muted transition-colors hover:bg-primary-soft hover:text-primary-deep focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:pointer-events-none disabled:opacity-60" onClick={() => setPartTime({ key, at: i })}>
                      <Clock3 className="size-4 shrink-0" aria-hidden />
                      {p.startTime && p.endTime ? timeRange({ startTime: p.startTime, endTime: p.endTime }) : "Same time"}
                    </button>
                  </span>
                )}
                {i > 0 && !held && !done && (
                  <button type="button" aria-label={`Remove ${p.name || `part ${i + 1}`}`} title="Remove" className="flex h-full w-9 cursor-pointer items-center justify-center border-l border-border text-foreground-muted transition-colors hover:bg-danger-soft hover:text-danger focus-visible:bg-danger-soft focus-visible:text-danger focus-visible:outline-none" onClick={() => setDraft(key, { parts: withoutPart(parts, i) })}>
                    <X className="size-4" aria-hidden />
                  </button>
                )}
              </span>
            </Fragment>
            );
          })}
        </div>
        {(problem ?? clash) && <p role={problem ? undefined : "alert"} className="mt-1.5 text-xs font-medium text-danger">{problem ?? clash}</p>}
      </>
    );
  };

  const editorRow = (row: Row, number: number | string) => {
    const draft = row.draft;
    const problems = problemsOf(draft, row.key);
    const saved = papers.find((p) => p.id === row.paperId);
    const original = saved?.date;
    const shown = (key: keyof typeof problems) => (tried ? problems[key] : undefined);
    const dayProblem = clashOf(row).paper ?? shown("date");
    // The row keeps the look of a saved one: the day and date as text (the date changes behind its small calendar icon), the subject in a dropdown.
    // The time is not changed here (2026-12-09, the user: "time change ki zarurat nahi"): a new paper takes the class's time, set on top.
    return (
      <tr ref={reveal} className="bg-primary-soft/30">
        <td>{number}</td>
        <td className="whitespace-nowrap">{draft.date ? sheetDay(draft.date) : "–"}</td>
        <td>
          <span className="flex items-center gap-1 whitespace-nowrap">
            {draft.date ? sheetDate(draft.date) : "–"}
            {!isOver(row) && <DateIconPicker label="Change the day" value={draft.date} onChange={(v) => setDay(row.key, v)} min={earliestFor(row.key) > exam.endDate ? exam.endDate : earliestFor(row.key)} max={exam.endDate} invalid={!!dayProblem} note={offNote} unavailable={(d) => d > exam.endDate || d < earliestFor(row.key) || dayPassed(d, today, original) || isOffDay(d) || (d !== original && takenDays(row.key).has(d)) || !!partOn(d, row.key, hoursOf(row))} />}
          </span>
          {dayProblem && <p role="alert" className="mt-1 text-xs font-medium text-danger">{dayProblem}</p>}
        </td>
        <td className="min-w-56 space-y-1.5">
          <SearchSelect
            id={`cell-subject-${row.key}`}
            aria-label="Subject"
            placeholder="Pick or type a subject"
            popoverClassName="max-w-96"
            value={draft.subjectId}
            disabled={isOver(row)}
            options={listedFor(draft.subjectId, row.key)}
            create={{ idle: "", typed: (t) => `Add “${t}”`, onCreate: (t) => addSubject(row.key, t), inPlace: true }}
            onChange={(v) => setDraft(row.key, { subjectId: v })}
          />
          {shown("subject") && <p className="text-xs font-medium text-danger">{shown("subject")}</p>}
        </td>
        {showTime && (
          <td className="whitespace-nowrap">
            {timeRange(hoursOf(row))}
          </td>
        )}
        {marksCell(row)}
        {/* The topic is written in the box it is read in; the box grows with the words, which wrap (the server keeps up to 500 letters; 2026-12-31, the owner: 200 was too few). */}
        <td className="min-w-48">
          <Textarea aria-label="Syllabus" disabled={isOver(row)} rows={1} maxLength={MAX_TOPIC} placeholder="Syllabus (optional)" value={draft.topic} onChange={(e) => setDraft(row.key, { topic: e.target.value })} className="field-sizing-content min-h-10 w-full resize-none [overflow-wrap:anywhere]" />
        </td>
        <td>
          <span className="flex justify-end">
            <button type="button" aria-label={row.paperId ? "Stop changing this paper" : "Discard this row"} title={row.paperId ? "Stop changing" : "Discard this row"} className={cn(roundButton, "bg-surface-muted text-foreground-muted hover:bg-border/60 hover:text-foreground")} onClick={() => askDiscard(row)} disabled={busy}>
              <X className="size-4" aria-hidden />
            </button>
          </span>
        </td>
      </tr>
    );
  };

  // Only the days that have something are rows (2026-12-09, the user: "default sare date mat do"): the days with a paper, the days a row was opened on,
  // and a day left out between the first and the last paper (not a Sunday, not a holiday), which says Gap once it is saved.
  // A paper being changed counts on the day its row is on now.
  const paperDays = papers.map((p) => rows.find((r) => r.paperId === p.id)?.at ?? p.date).sort();
  const firstPaper = paperDays[0];
  const lastPaper = paperDays.at(-1);
  /** The orals and practicals held apart from their paper: each is said on its day, at its time. */
  const partsOn = papers.filter((p) => !rows.some((r) => r.paperId === p.id)).flatMap((p) => sittingsOf(p).map((part) => ({ paper: p, part, date: part.date })));
  const gapDays = firstPaper === undefined ? [] : examDates(firstPaper, lastPaper ?? firstPaper).filter((d) => !paperDays.includes(d) && !isOffDay(d) && !partsOn.some((x) => x.date === d));
  const shownDays = [...new Set([...paperDays, ...rows.map((r) => r.at), ...partsOn.map((x) => x.date), ...gapDays])].sort();

  return (
    <>
      <LeaveGuard when={rows.some((r) => JSON.stringify(r.draft) !== r.was)} params={["exam", "tab", "class"]} />
      <DateSheet
        plain
        title={`${exam.name} · ${examDays(exam.startDate, exam.endDate)}`}
        forText={klass.name}
        time={null}
        top={
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="text-base">{klass.name}</p>
              <span className="inline-flex min-h-10 flex-wrap items-center gap-2 rounded-xl border border-border bg-primary-soft/40 py-1 pl-3 pr-1.5">
                <Clock3 className="size-4 text-primary" aria-hidden />
                <span>{timeWords(timing, exam.reportBefore)}</span>
                {others > 0 && ownTiming(exam, klass.id) && <Badge tone="warning">Only {klass.name}</Badge>}
                {!readOnly && (
                  <Button size="sm" variant="outline" aria-label="Change the exam time" onClick={() => setTimeOpen(true)}>
                    <Pencil className="size-3.5" aria-hidden />
                    Change
                  </Button>
                )}
              </span>
            </div>
            <span className="flex flex-wrap gap-2">
              {!readOnly && toCopy.length > 0 && (
                <Button variant="outline" disabled={busy || studied.isLoading || structure.isLoading || papers.length >= MAX_PAPERS} onClick={() => setCopying(true)}>
                  <Copy className="size-4" aria-hidden />
                  Copy from class
                </Button>
              )}
              <Button variant="outline" onClick={() => setPreviewing(true)}>
                <Eye className="size-4" aria-hidden />
                Preview
              </Button>
            </span>
          </>
        }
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
          readOnly ? (
            pastYear ? undefined : <p className="text-sm text-foreground-muted">This exam is over, so it cannot be changed.</p>
          ) : (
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
              <th scope="col" className="w-40">Date</th>
              <th scope="col" className="w-80">Subject</th>
              {showTime && <th scope="col">Time</th>}
              <th scope="col" className={rows.length > 0 ? "w-96" : "w-44"}>Marks</th>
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
              // The papers of the day in their order; a paper being changed is its open row, below, on the day picked for it.
              for (const p of papers.filter((x) => x.date === date)) {
                if (rows.some((r) => r.paperId === p.id)) continue;
                const number = ++paperNumber;
                const own = p.chapters?.find((c) => c.classId === klass.id);
                out.push(
                  <tr key={p.id} className="transition-colors hover:bg-surface-muted/40">
                    {dayCells(date, number)}
                    <td>
                      <span className="font-semibold">{p.subject.name}</span>
                      {teacherNameOf(p) && <span className="text-foreground-muted">{` (${teacherNameOf(p)})`}</span>}
                      {alsoWith(p)}
                      {p.holiday && (
                        <span className="mt-1 block">
                          <Badge tone="warning">Holiday: {p.holiday}</Badge>
                        </span>
                      )}
                    </td>
                    {showTime && (
                      <td className="whitespace-nowrap">
                        {clock12(p.startTime)} to {clock12(p.endTime)}
                        {p.reportTime && <span className="block text-xs font-semibold text-primary-deep">{comeBy(p.reportTime)}</span>}
                      </td>
                    )}
                    <td>
                      <span className="font-semibold">{outOfText(p)}</span>
                      {!!p.parts?.length && <span className="block text-xs text-foreground-muted">{partsText(p.parts)}</span>}
                    </td>
                    {/* The whole syllabus, not a button (2026-12-31, the owner): the school's words, then what the class's teacher wrote. */}
                    <td className="min-w-64">
                      <SyllabusWords name={p.subject.name} topic={p.topic} text={own?.text} files={own?.files} />
                    </td>
                    <td>
                      {!readOnly && (!p.closed || stillToCome(p)) && (
                        <span className="flex justify-end gap-1">
                          <button type="button" aria-label={`Change ${p.subject.name}`} title="Edit" className={cn(roundButton, "bg-primary-soft text-primary hover:bg-primary/15")} onClick={() => openPaper(p)}>
                            <Pencil className="size-4" aria-hidden />
                          </button>
                          {!p.closed && (
                            <button type="button" aria-label={`Take ${p.subject.name} off ${klass.name}`} title="Remove" className={cn(roundButton, "bg-danger-soft text-danger hover:bg-danger/15")} onClick={() => setAsking(p)}>
                              <Trash2 className="size-4" aria-hidden />
                            </button>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              }
              // The rows open on this day: numbered at once, in order (2026-12-09, the user: not a dash that turns into 3 after Save).
              for (const r of rows) if (r.at === date) out.push(<Fragment key={r.key}>{editorRow(r, ++paperNumber)}{moreRow(r)}</Fragment>);
              for (const x of partsOn.filter((x) => x.date === date))
                out.push(
                  <tr key={`${x.paper.id}-${x.part.name}`}>
                    {dayCells(date, "")}
                    <td>
                      <span className="font-semibold">{x.paper.subject.name}</span>
                      <span className="ml-2">
                        <Badge tone="primary">{x.part.name}</Badge>
                      </span>
                    </td>
                    {showTime && <td className="whitespace-nowrap">{timeRange(x.part)}</td>}
                    <td className="font-semibold">{x.part.max ?? "Grade"}</td>
                    <td colSpan={2} />
                  </tr>
                );
              if (out.length > 0) return out;
              // A day with nothing on it that is shown: a gap between papers.
              return [
                <tr key={date}>
                  {dayCells(date, "–")}
                  <td colSpan={showTime ? 5 : 4}>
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
        {/* Right under the last row, in the box (2026-12-31, the owner; it was above, at the right of the class). */}
        {!readOnly && (
          <div className="border-t border-border/70 px-3 py-3">
            <Button disabled={!next || busy} onClick={() => next && openNew(next, true)}>
              <Plus className="size-4" aria-hidden />
              {papers.length > 0 ? "Add another subject" : "Add subject"}
            </Button>
          </div>
        )}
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
                  {!pastYear && ((!p.closed && !exam.closed) || p.marked > 0) && (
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

      {partTime &&
        rows
          .filter((r) => r.key === partTime.key && r.draft.parts[partTime.at])
          .map((r) => {
            const part = r.draft.parts[partTime.at];
            const own = part.startTime && part.endTime ? { startTime: part.startTime, endTime: part.endTime } : null;
            const sitting: Sitting = { owner: r.key, part: partTime.at, label: part.name, date: part.date || r.draft.date, ...(own ?? hoursOf(r)) };
            return (
              <PartTimeDialog
                key={r.key}
                sitting={sitting}
                name={part.name || "Part"}
                exam={hoursOf(r)}
                own={own}
                all={sittings}
                onSet={(next) => setDraft(r.key, { parts: r.draft.parts.map((p, i) => (i === partTime.at ? { ...p, startTime: next?.startTime ?? "", endTime: next?.endTime ?? "" } : p)) })}
                onClose={() => setPartTime(null)}
              />
            );
          })}
      {timeOpen && <ExamTimeDialog exam={exam} klass={klass} onClose={() => setTimeOpen(false)} />}
      {copying && <CopyTimetableDialog into={klass.name} classes={toCopy} onCopy={copyFrom} onClose={() => setCopying(false)} />}
      {previewing && <ExamPreview exam={exam} klass={klass} papers={previewPapers()} onClose={() => setPreviewing(false)} />}
      {removing && (
        <ConfirmModal title="Are you sure?" confirmLabel={removing.paperId ? "Discard changes" : "Remove"} onConfirm={async () => discard(removing.key)} onClose={() => setRemoving(null)}>
          <p>{removing.paperId ? `What you changed on ${dayLabel(removing.at)} is not saved.` : `The row of ${dayLabel(removing.at)} will be removed.`}</p>
        </ConfirmModal>
      )}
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
