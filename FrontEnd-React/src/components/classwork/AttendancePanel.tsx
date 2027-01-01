import { useEffect, useState } from "react";
import { Link } from "react-router";
import { CalendarOff, CalendarPlus, CheckCheck, Pencil, RotateCcw, Save, Search, Trash2 } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { classroomApi, useGetAttendanceQuery, useRemoveLeaveMutation, useSaveAttendanceMutation } from "../../redux/api/classroomApi";
import { useAppDispatch } from "../../redux/hooks";
import { dayRange, daysWord, shortDay } from "../../utils/calendar";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { absentAsk } from "../../utils/absentAsk";
import { todayInIndia } from "../../utils/students";
import type { AttendanceStatus, SheetLeave } from "../../types";
import { AttendanceDonut } from "../attendance/AttendanceDonut";
import { GiveAttendance } from "../attendance/GiveAttendance";
import { MARKS, SUMMARY_LINES as SUMMARY, isLit, isSunday, markTip } from "../attendance/marks";
import { Select } from "../ui/Select";
import { StudentAvatar } from "../students/StudentAvatar";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { DayStepper } from "../ui/DayStepper";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { useResultModal } from "../ui/ResultModal";
import { Skeleton } from "../ui/Skeleton";
import { useAsk } from "../ui/useAsk";
import { AddLeaveDialog } from "./AddLeaveDialog";
import { AttendanceSideLists, type NotHere } from "./AttendanceSideLists";
import { ABSENT_REASONS, HALF_DAY_REASONS, LATE_REASONS, NOT_INFORMED, ReasonPicker } from "./ReasonPicker";
import { LeaveGuard } from "../ui/LeaveGuard";
import { StudentTags } from "../students/StudentTags";

type Show = "all" | AttendanceStatus;
const FILTERS: { value: Show; label: string }[] = [
  { value: "all", label: "All" },
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "late", label: "Late" },
  { value: "half_day", label: "Half day" },
  { value: "leave", label: "Leave" },
];
const NOT_HERE_WORDS: Record<AttendanceStatus, string> = { present: "Present", absent: "Absent", late: "Late", half_day: "Half day", leave: "Leave" };
/** How many periods a child who went home early was there. */
const PERIODS = Array.from({ length: 12 }, (_, i) => periodsWord(i + 1));

function periodsWord(n: number): string {
  return `${n} ${n === 1 ? "period" : "periods"}`;
}

/** From which day to which a child is on leave (or asked to be), why, and who asked or entered it. */
function LeaveLine({ name, leave, answer, onRemove }: { name: string; leave: SheetLeave; answer: boolean; onRemove: () => void }) {
  const asked = leave.status === "pending";
  return (
    <span className={cn("flex basis-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2.5 py-1.5 text-xs sm:ml-10", asked ? "bg-warning-soft/60" : "bg-info-soft/60")}>
      <span className={cn("font-bold", asked ? "text-warning" : "text-info")}>{`${asked ? "Leave asked" : "On leave"} ${dayRange(leave.fromDate, leave.toDate)} (${daysWord(leave.days)})`}</span>
      <span className="min-w-0 text-foreground">{leave.reason}</span>
      <span className="text-foreground-muted">{leave.appliedBy}</span>
      {asked && answer && (
        <Link to="/leaves" className="ml-auto font-bold text-primary-deep hover:underline">
          Answer it
        </Link>
      )}
      {leave.removable && (
        <button type="button" aria-label={`Remove leave of ${name}`} onClick={onRemove} className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-bold text-danger hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-danger/20">
          <Trash2 className="size-3.5" aria-hidden />
          Remove
        </button>
      )}
    </span>
  );
}

/**
 * A class's (or section's) attendance for a day (docs/parent-teacher-flow.md phase 3), in the look of the reference pictures (2026-11-22,
 * rebuilt as one card 2026-11-23): the day on top (arrows, a date box and Today, in no card, unless the page gives it: `date`), a card with the class, its
 * number of children and its class teacher, a search, and (the class teacher) **Mark all present** and **Reset**; every child with the roll
 * number, a photo, name and admission number, four short buttons P / A / L / Lv (Present to start with, an approved leave already Leave) and
 * a note; at the side **Today's summary**: a ring, the four counts and (the class teacher) the one orange **Save attendance**, after which a
 * window says how many were present, absent, late and on leave. The note (optional, 2026-11-06: "Fever") is seen by the school and the parent.
 * A holiday says so and has nothing to save. Everything here is of the whole class: the search and the filters only decide which children are
 * on screen.
 *
 * Since 2026-12-10 (as in the app): **Save attendance** asks "Are you sure?" with the counts first, and a saved day is only read, with
 * **Change attendance** (which asks too) to take it again and **Cancel** to leave it as it was.
 *
 * Since 2026-12-03: chips All / Present / Absent / Late / Leave show only those; the reason of an absence or a late coming is picked from a
 * dropdown or written; a child's leave says from which day to which and why; with `canRecordLeave` a leave can be entered (**Add leave**)
 * or one the school entered taken away; under the ring are the absent, late and leave children and the leave still to come. What was marked
 * and not saved yet is kept when the sheet is read again.
 *
 * The school only LOOKS (`canMark` false): the marks are fixed, and a day nobody took is NOT shown as everyone Present (the server's
 * Present is only where a day starts): no mark is lit, the ring and the counts say "Not taken" (a Sunday says there is no school). A child
 * on leave has Leave lit and the words "On leave" in the note; an absence with no reason says "Not informed".
 *
 * `date` makes the page the one that picks the day (the teacher given today's attendance), so the panel has no day filter;
 * `title` is what the class is called there ("Class 5A": a class with one section is just "Class 6"). (Attendance > Student, the school's page,
 * shows every class through `StudentDayList` since 2026-11-22; this panel is the class teacher's, in their class page and on their Attendance
 * tab.)
 */
export function AttendancePanel({ classId, sectionId, canMark = false, date: given, title }: { classId: string; sectionId: string | null; canMark?: boolean; date?: string; title?: string }) {
  const today = todayInIndia();
  // Only the class teacher takes the day (2026-11-17); the school, and anyone else who may see it, gets the marks without the buttons.
  const [own, setOwn] = useState(today);
  const date = given ?? own;
  const res = useGetAttendanceQuery({ classId, sectionId, date: date || today });
  const [save, { isLoading: saving }] = useSaveAttendanceMutation();
  const [removeLeave, { isLoading: removing }] = useRemoveLeaveMutation();
  const sheet = res.currentData?.data;
  // Only what was changed here: every other child shows what the sheet says, so reading it again loses nothing.
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [periods, setPeriods] = useState<Record<string, number>>({});
  const [find, setFind] = useState("");
  const [show, setShow] = useState<Show>("all");
  /** The child the Add leave window is open for ("" for none chosen yet); null when it is shut. */
  const [adding, setAdding] = useState<string | null>(null);
  const [taking, setTaking] = useState<{ studentId: string; name: string; leave: SheetLeave } | null>(null);
  const result = useResultModal();
  const sure = useAsk();
  const dispatch = useAppDispatch();
  // A day already saved is only read until the class teacher says they want to change it (2026-12-10, the owner; as in the app).
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<"change" | "save" | null>(null);
  useEffect(() => {
    setMarks({});
    setReasons({});
    setPeriods({});
    setShow("all");
    setEditing(false);
    setAsking(null);
  }, [classId, sectionId, date]);
  const marking = canMark && (!sheet?.saved || editing);

  // The class teacher has the marks to change (a day not saved starts as Present); the school sees only a day that was taken.
  const taken = canMark || !!sheet?.saved;
  const statusOf = (studentId: string, saved: AttendanceStatus) => marks[studentId] ?? saved;
  const reasonOf = (s: { id: string; reason: string | null }) => reasons[s.id] ?? s.reason ?? "";
  // A child with no mark on a saved day (they joined after it): to whoever only reads there is nothing to show; whoever marks starts them as the sheet does.
  const blank = (s: { unmarked?: true }) => !marking && !!s.unmarked;

  const periodsOf = (s: { id: string; periods?: number }) => periods[s.id] ?? s.periods;

  /** A child's line of the save: a reason goes only with an absence, a late coming or a half day, and only when one was given. */
  const markOf = (s: { id: string; status: AttendanceStatus; reason: string | null; periods?: number }) => {
    const status = statusOf(s.id, s.status);
    const reason = reasonOf(s).trim();
    return { studentId: s.id, status, ...(status === "half_day" ? { periods: periodsOf(s) } : {}), ...((status === "absent" || status === "late" || status === "half_day") && reason ? { reason } : {}) };
  };

  /** A mark tapped: Absent asks first, and so does taking Absent off for another mark (2027-01-01, the owner). */
  function mark(s: { id: string; name: string; status: AttendanceStatus }, next: AttendanceStatus) {
    const was = statusOf(s.id, s.status);
    const go = () => setMarks((all) => ({ ...all, [s.id]: next }));
    if (next === "absent" || was === "absent") sure.ask(absentAsk(s.name, next === "absent"), go);
    else go();
  }

  /** Save pressed: a half day needs its periods first; then "Are you sure?". */
  function askToSave() {
    const missing = sheet?.students.find((s) => statusOf(s.id, s.status) === "half_day" && !periodsOf(s));
    if (missing) result.failed("Attendance not saved", `Choose how many periods ${missing.name} was there.`);
    else setAsking("save");
  }

  async function send() {
    if (!sheet) return;
    try {
      const saved = (await save({ classId, sectionId, date: sheet.date, marks: sheet.students.map(markOf) }).unwrap()).data;
      // The saved day at once, so the page does not stand open while it is read again.
      dispatch(classroomApi.util.updateQueryData("getAttendance", { classId, sectionId, date: date || today }, () => ({ success: true, data: saved })));
      stopEditing();
      const c = saved.counts;
      result.done("Attendance saved", `${saved.label}, ${shortDay(saved.date)}: ${c.present} present, ${c.absent} absent, ${c.late} late, ${c.half_day ? `${c.half_day} half day, ` : ""}${c.leave} on leave.`);
    } catch (err) {
      result.failed("Attendance not saved", getApiError(err)?.message ?? "Please try again.");
    }
  }

  /** Everyone Present, except a child on an approved leave (that is not an absence to undo); the notes go with the absences. */
  function markAllPresent() {
    if (!sheet) return;
    setMarks(Object.fromEntries(sheet.students.map((s) => [s.id, statusOf(s.id, s.status) === "leave" ? "leave" : "present"])));
    setReasons(Object.fromEntries(sheet.students.map((s) => [s.id, ""])));
    setPeriods({});
  }

  /** Out of changing a saved day: what was tapped and not saved is dropped. */
  function stopEditing() {
    setEditing(false);
    reset();
  }

  /** Back to what the day was when it was opened: the saved marks and notes, or Present with an approved leave as Leave. */
  function reset() {
    setMarks({});
    setReasons({});
    setPeriods({});
  }

  /** The leave is gone: the child's line goes back to what the sheet says. */
  async function takeLeaveAway() {
    if (!taking) return;
    try {
      await removeLeave(taking.leave.id).unwrap();
      setMarks(({ [taking.studentId]: _gone, ...rest }) => rest);
    } catch (err) {
      result.failed("Leave not removed", getApiError(err)?.message ?? "Please try again.");
    }
    setTaking(null);
  }

  const everyone = sheet?.students ?? [];
  const counts: Record<AttendanceStatus, number> = { present: 0, absent: 0, late: 0, half_day: 0, leave: 0 };
  if (taken) for (const s of everyone) if (!blank(s)) counts[statusOf(s.id, s.status)] += 1;
  const unmarked = everyone.filter((s) => s.unmarked).length;
  const word = find.trim().toLowerCase();
  const shown = everyone.filter(
    (s) =>
      (show === "all" || (!blank(s) && statusOf(s.id, s.status) === show)) &&
      (!word || s.name.toLowerCase().includes(word) || s.admissionNumber.toLowerCase().includes(word) || String(s.rollNumber ?? "").includes(word))
  );
  // How many children the class has: not what a search left.
  const total = sheet?.total ?? everyone.length;
  const mayRecord = canMark && !!sheet?.canRecordLeave;

  const notHere: NotHere[] = everyone.flatMap((s) => {
    const status = statusOf(s.id, s.status);
    if (blank(s) || status === "present") return [];
    const there = periodsOf(s);
    const why =
      status === "leave"
        ? (s.leave?.reason ?? s.reason ?? "")
        : status === "half_day"
          ? [there ? periodsWord(there) : "", reasonOf(s).trim()].filter(Boolean).join(" · ")
          : reasonOf(s).trim() || NOT_INFORMED;
    return [{ id: s.id, name: s.name, admissionNumber: s.admissionNumber, status, note: why ? `${NOT_HERE_WORDS[status]} · ${why}` : NOT_HERE_WORDS[status] }];
  });

  return (
    <section aria-label="Attendance of the day" className="space-y-4">
      <LeaveGuard when={marking && [marks, reasons, periods].some((typed) => Object.keys(typed).length > 0)} params={["class", "section", "tab", "view"]}>
        <p>The attendance you marked is not saved yet. If you leave now, it is lost.</p>
      </LeaveGuard>
      {/* The one filter (2026-12-01): which day, on the page itself (no card), above the sheet it opens. */}
      {given === undefined && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div role="search" aria-label="Choose the day" className="flex flex-wrap items-center gap-2.5">
            <Field id="attendance-day" label="Date" quiet hideLabel className="w-full sm:w-auto">
              <DayStepper id="attendance-day" label="Date" value={own} onChange={setOwn} max={today} jump={{ label: "Today", value: today }} />
            </Field>
          </div>
          {/* Outside the sheet, so it is there on a holiday too: a day to come can be given. */}
          {sheet?.handOver && <GiveAttendance classId={classId} sectionId={sectionId} date={sheet.date} given={sheet.handOver.given} canChange />}
        </div>
      )}

      {res.isFetching && !sheet ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : !sheet ? (
        <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the attendance."}</Card>
      ) : sheet.holiday ? (
        <Card className="flex items-center gap-3 border-danger-line bg-danger-soft/50 px-5 py-4 text-sm font-semibold text-danger">
          <CalendarOff className="size-5" aria-hidden />
          Holiday: {sheet.holiday.title}
        </Card>
      ) : !taken && isSunday(sheet.date) ? (
        <Card className="flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground-muted">
          <CalendarOff className="size-5" aria-hidden />
          Sunday: no school
        </Card>
      ) : total === 0 ? (
        <Card className="px-5 py-8 text-center text-sm text-foreground-muted">No child is in this class yet</Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5">
              <div className="min-w-0">
                <h2 className="truncate text-base font-bold text-foreground">
                  {title ?? sheet.label} · {total} {total === 1 ? "student" : "students"}
                </h2>
                {sheet.classTeacher && <p className="mt-0.5 text-xs text-foreground-muted">{`${sheet.motherWay ? "Mother teacher" : "Class teacher"}: ${sheet.classTeacher.name}`}</p>}
              </div>
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <div className="w-full min-w-[12rem] sm:w-56">
                  <Input aria-label="Search the children" icon={Search} placeholder="Search student" maxLength={60} value={find} onChange={(e) => setFind(e.target.value)} />
                </div>
                {marking && (
                  <>
                    <Button variant="outline" onClick={() => (counts.absent + counts.late + counts.half_day > 0 ? sure.ask({ say: "Every child except those on leave will be marked present. The absent, late and half day marks are lost.", yes: "Yes, all present" }, markAllPresent) : markAllPresent())}>
                      <CheckCheck className="size-4" aria-hidden />
                      Mark all present
                    </Button>
                    <Button variant="outline" onClick={() => ([marks, reasons, periods].some((typed) => Object.keys(typed).length > 0) ? sure.ask({ say: "What you marked here and did not save will be lost.", yes: "Yes, reset", danger: true }, reset) : reset())}>
                      <RotateCcw className="size-4" aria-hidden />
                      Reset
                    </Button>
                  </>
                )}
                {mayRecord && marking && (
                  <Button variant="outline" onClick={() => setAdding("")}>
                    <CalendarPlus className="size-4" aria-hidden />
                    Add leave
                  </Button>
                )}
              </div>
            </div>

            {taken && (
              <div role="group" aria-label="Show" className="flex flex-wrap gap-2 border-b border-border bg-surface-muted/40 px-4 py-2.5">
                {FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={show === f.value}
                    onClick={() => setShow(f.value)}
                    className={cn(
                      "inline-flex h-8 items-center gap-2 rounded-full border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
                      show === f.value ? "border-primary bg-primary-soft text-primary-deep" : "border-border bg-surface text-foreground-muted hover:text-foreground"
                    )}
                  >
                    {f.value !== "all" && <span aria-hidden className={cn("size-2 rounded-full", MARKS.find((m) => m.value === f.value)?.dot)} />}
                    {`${f.label} (${f.value === "all" ? everyone.length : counts[f.value]})`}
                  </button>
                ))}
              </div>
            )}

            {shown.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-foreground-muted">Nobody matches</p>
            ) : (
              <ul aria-label="Attendance" className="divide-y divide-border">
                {shown.map((s) => {
                  // What is lit: the class teacher's marks; for the school only a day that was taken (null: nothing).
                  const status = taken && !blank(s) ? statusOf(s.id, s.status) : null;
                  // A child with no roll number is shown under the place in the CLASS (the server says it): a search's short list never renumbers them.
                  const roll = s.rollNumber ?? s.position ?? everyone.indexOf(s) + 1;
                  // The note, in a column of its own: the class teacher picks or writes it for an absence or a late coming; the school reads it.
                  const there = periodsOf(s);
                  const note = marking ? (
                    status === "half_day" ? (
                      <span className="flex w-full min-w-0 flex-wrap items-center gap-2">
                        <span className="w-full shrink-0 sm:w-32">
                          <Select
                            aria-label={`Periods of ${s.name}`}
                            options={PERIODS}
                            placeholder="Periods"
                            value={there ? periodsWord(there) : ""}
                            onChange={(word) => setPeriods((all) => ({ ...all, [s.id]: parseInt(word, 10) }))}
                            triggerClassName="h-9 min-h-9 text-sm"
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <ReasonPicker of={s.name} blank options={HALF_DAY_REASONS} maxLength={200} value={reasons[s.id] ?? s.reason ?? ""} onChange={(reason) => setReasons((all) => ({ ...all, [s.id]: reason }))} />
                        </span>
                      </span>
                    ) : status === "absent" || status === "late" ? (
                      <ReasonPicker of={s.name} blank options={status === "late" ? LATE_REASONS : ABSENT_REASONS} maxLength={200} value={reasons[s.id] ?? s.reason ?? ""} onChange={(reason) => setReasons((all) => ({ ...all, [s.id]: reason }))} />
                    ) : status === "leave" && !s.leave && mayRecord ? (
                      <Button variant="outline" size="sm" onClick={() => setAdding(s.id)}>
                        <CalendarPlus className="size-4" aria-hidden />
                        Add leave dates
                      </Button>
                    ) : null
                  ) : blank(s) ? (
                    <span className="text-sm font-semibold text-foreground-muted">Not marked</span>
                  ) : status === "leave" && !s.leave ? (
                    <span className="inline-flex items-center gap-2 text-sm text-foreground">
                      <span className="rounded-full bg-info-soft px-2.5 py-1 text-xs font-bold text-info">On leave</span>
                      {s.reason && <span className="min-w-0 truncate">{s.reason}</span>}
                    </span>
                  ) : status === "half_day" ? (
                    <span className="min-w-0 truncate text-sm text-foreground">{[s.periods ? periodsWord(s.periods) : "", s.reason].filter(Boolean).join(" · ")}</span>
                  ) : status === "absent" || status === "late" ? (
                    <span className={cn("min-w-0 truncate text-sm", s.reason ? "text-foreground" : "text-foreground-muted")}>{s.reason || NOT_INFORMED}</span>
                  ) : null;
                  return (
                    <li key={s.id} aria-label={s.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
                      <span className="w-7 shrink-0 text-sm font-semibold text-foreground-muted">{String(roll).padStart(2, "0")}</span>
                      <StudentAvatar name={s.name} seed={s.admissionNumber} size="sm" />
                      <span className="min-w-0 flex-1 basis-36 sm:w-52 sm:flex-none">
                        <span className="flex min-w-0 items-center font-semibold text-foreground">
<span className="truncate">{s.name}</span>
<StudentTags id={s.id} />
</span>
                        <span className="text-xs text-foreground-muted">{s.admissionNumber}</span>
                      </span>
                      <span role="radiogroup" aria-label={`Mark of ${s.name}`} className="flex gap-1.5">
                        {MARKS.map((m) => (
                          <label
                            key={m.value}
                            title={markTip(m)}
                            className={cn(
                              "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-xs font-bold transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-primary/20",
                              marking ? "cursor-pointer" : "cursor-default",
                              isLit(status, m.value) ? m.on : cn("border-border bg-surface text-foreground-muted", marking && "hover:bg-surface-muted hover:text-foreground")
                            )}
                          >
                            <input type="radio" className="sr-only" name={`mark-${s.id}`} disabled={!marking} checked={status === m.value} onChange={() => mark(s, m.value)} />
                            <span aria-hidden>{m.letter}</span>
                            <span className="sr-only">{m.label}</span>
                          </label>
                        ))}
                      </span>
                      {/* On a phone a line with no note has no empty space for one; on a wide screen the column stays, so the notes line up. */}
                      <span className={cn("min-w-0 basis-full items-center sm:flex sm:min-h-9 sm:flex-1 sm:basis-64", note ? "flex" : "hidden")}>{note}</span>
                      {s.leave && <LeaveLine name={s.name} leave={canMark && !marking ? { ...s.leave, removable: false } : s.leave} answer={mayRecord} onRemove={() => setTaking({ studentId: s.id, name: s.name, leave: s.leave! })} />}
                    </li>
                  );
                })}
              </ul>
            )}
            {(word || show !== "all") && shown.length > 0 && (
              <p className="border-t border-border bg-surface-muted/50 px-4 py-2.5 text-xs text-foreground-muted">
                Showing {shown.length} of {total}
              </p>
            )}
          </div>

          {/* The side stays in view down a long class (Save is at its top), and scrolls by itself when it is taller than the window. */}
          <div className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <section aria-label="Summary of the day" className="rounded-[var(--radius-card)] border border-border bg-surface p-5 shadow-card">
              <h3 className="text-base font-semibold text-foreground">{sheet.date === today ? "Today's summary" : `Summary of ${shortDay(sheet.date)}`}</h3>
              <div className="mt-4">
                <AttendanceDonut counts={counts} taken={taken} />
              </div>
              <dl className="mt-5 space-y-2.5">
                {SUMMARY.map((line) => (
                  <div key={line.value} className="flex items-center justify-between gap-3 text-sm">
                    <dt className="flex items-center gap-2 text-foreground-muted">
                      <span aria-hidden className={cn("size-2.5 rounded-full", MARKS.find((m) => m.value === line.value)?.dot)} />
                      {line.label}
                    </dt>
                    <dd className="font-bold text-foreground">{taken ? counts[line.value] : "–"}</dd>
                  </div>
                ))}
              </dl>
              {sheet.saved && sheet.markedBy && <p className="mt-4 text-xs text-foreground-muted">Saved by {sheet.markedBy.name}</p>}
              {/* The class teacher's day starts as everyone Present: this says it is not kept until Save is pressed. */}
              {!sheet.saved && canMark && <p className="mt-4 text-xs font-semibold text-warning">Not saved yet</p>}
              {sheet.saved && canMark && unmarked > 0 && <p className="mt-1 text-xs font-semibold text-warning">{`${unmarked} ${unmarked === 1 ? "student is" : "students are"} not marked yet`}</p>}
              {marking && (
                <Button variant="accent" size="lg" className="mt-5 w-full" loading={saving} onClick={askToSave}>
                  {!saving && <Save className="size-4" aria-hidden />}
                  Save attendance
                </Button>
              )}
              {marking && sheet.saved && (
                <Button variant="outline" className="mt-2 w-full" onClick={stopEditing}>
                  Cancel
                </Button>
              )}
              {canMark && !marking && (
                <Button variant="outline" size="lg" className="mt-5 w-full" onClick={() => setAsking("change")}>
                  <Pencil className="size-4" aria-hidden />
                  Change attendance
                </Button>
              )}
            </section>
            {taken && <AttendanceSideLists notHere={notHere} upcoming={sheet.upcomingLeaves ?? []} />}
          </div>
        </div>
      )}

      {adding !== null && sheet && (
        <AddLeaveDialog
          students={everyone}
          studentId={adding}
          date={sheet.date}
          onClose={() => setAdding(null)}
          onSaved={(leave) => {
            setAdding(null);
            // The day on screen is one of the leave's: the child is on Leave here (kept with Save attendance).
            if (leave.fromDate <= sheet.date && sheet.date <= leave.toDate) setMarks((all) => ({ ...all, [leave.studentId]: "leave" }));
          }}
        />
      )}
      {asking && sheet && (
        <AppModal
          title={asking === "save" ? "Are you sure?" : "Change attendance?"}
          icon={asking === "save" ? Save : Pencil}
          size="sm"
          onClose={() => setAsking(null)}
          footer={
            <>
              <HeroButton variant="secondary" onPress={() => setAsking(null)}>
                Cancel
              </HeroButton>
              <HeroButton
                variant="primary"
                onPress={() => {
                  setAsking(null);
                  if (asking === "save") void send();
                  else setEditing(true);
                }}
              >
                {asking === "save" ? "Save" : "Change"}
              </HeroButton>
            </>
          }
        >
          <p className="text-sm text-foreground">
            {`${title ?? sheet.label}, ${shortDay(sheet.date)}: `}
            {asking === "save"
              ? `${counts.present} present, ${counts.absent} absent, ${counts.late} late, ${counts.half_day ? `${counts.half_day} half day, ` : ""}${counts.leave} on leave.`
              : "the attendance is already saved. Do you want to change it?"}
          </p>
        </AppModal>
      )}
      {taking && (
        <AppModal
          title="Remove this leave?"
          icon={Trash2}
          size="sm"
          busy={removing}
          onClose={() => setTaking(null)}
          footer={
            <>
              <HeroButton variant="secondary" onPress={() => setTaking(null)} isDisabled={removing}>
                Cancel
              </HeroButton>
              <HeroButton variant="primary" isPending={removing} onPress={() => void takeLeaveAway()}>
                Remove leave
              </HeroButton>
            </>
          }
        >
          <p className="text-sm text-foreground">
            {taking.name}, {dayRange(taking.leave.fromDate, taking.leave.toDate)}: {taking.leave.reason}
          </p>
        </AppModal>
      )}
      {sure.dialog}
      {result.modal}
    </section>
  );
}
