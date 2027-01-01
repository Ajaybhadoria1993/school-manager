import { clock12 } from "../../utils/clock";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useBlocker, useSearchParams } from "react-router";
import { CircleAlert, CircleCheck, Clock3, Copy, Eraser, Eye, ListOrdered, Save, Undo2 } from "lucide-react";
import { DAY_NAMES, SUBJECT_PRESETS } from "../../constants/timetable";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useGetCalendarQuery } from "../../redux/api/classroomApi";
import { dayRange, eventsOnDay, yearRange } from "../../utils/calendar";
import {
  useGetGridQuery,
  useGetSubjectsQuery,
  useQuickAddSubjectsMutation,
  useRemoveOneDayMutation,
  useResetGridWeekMutation,
  useFreeTeacherMutation,
  useResetGridMutation,
  useSaveGridMutation,
  useSaveOneDayMutation,
} from "../../redux/api/timetableApi";
import { getApiError } from "../../utils/apiErrors";
import { unitTag } from "../../redux/api/timetableApi";
import { PRESET_PREFIX, applyMotherTeacher, buildModel, cellAt, cellKey, changeLesson, clearCell, isPrePrimaryName, leaveOfLesson, localProblems, placeAcrossWeek, placeOnDays, placedCounts, sameGrid, subjectAccents, subjectChoices, subjectColors, teacherAcrossWeek, teacherChoices, teacherOf, teacherOnDays, teacherOnRange, teacherTrouble, weekDayDate, weekDayIso, openingWeek, weekTabOf, type Spread, type SubjectChoice } from "../../utils/timetable";
import { todayInIndia } from "../../utils/students";
import { Badge } from "../ui/Badge";
import type { ClassWeekStatus, GridAllotment, GridCell, GridView, Issue, Lesson, TeacherChange, UnitRef } from "../../types";
import { dayAndMonth, giveEveryPeriod, oneDayDate, periodDates, savedTeacherOf, standingChanges, teacherQuestion, type TeacherAsk } from "../../utils/teacherChange";
import { TeacherChangeDialog, type OwnWeekNote, type TeacherScope } from "./TeacherChangeDialog";
import { SaveLeaveDialog } from "./SaveLeaveDialog";
import { SaveWeeksDialog } from "./SaveWeeksDialog";
import { ClearWeekDialog } from "./ClearWeekDialog";
import { SameAsWeekOneDialog, type WeekClash } from "./SameAsWeekOneDialog";
import { ClassTeacherButton } from "../schoolClass/ClassTeacherButton";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { useAsk } from "../ui/useAsk";
import { ClassTimingDialog } from "./ClassTimingDialog";
import { CopyDialog, LessonDialog } from "./GridDialogs";
import { GridTable } from "./GridTable";
import { PeriodPicker } from "./PeriodPicker";
import { MonthArrows, WeekTabs } from "./WeekTabs";
import { MonthPreview } from "./MonthPreview";
import { MotherWeek } from "./MotherWeek";
import { allToMother } from "../../utils/dayPlan";
import { cn } from "../../utils/helpers";

/** Where an issue is, in words: "Monday period 3", or nothing for one about the whole week. */
const placeOf = (i: Issue) => (i.day && i.period ? `${DAY_NAMES[i.day]} period ${i.period}` : i.day ? DAY_NAMES[i.day] : "");

/** A page of the app without the teacher being assigned: ending that (Done) leaves nothing behind. */
const pageOf = ({ pathname, search }: { pathname: string; search: string }) => {
  const query = new URLSearchParams(search);
  query.delete("teacher");
  return `${pathname}?${query.toString()}`;
};

/** The grid of one class, with its tools. Mounted again for every class (`key`), so nothing of one class is ever shown under another. */
function Workspace({
  view: saved,
  unit,
  week,
  onWeek,
  month,
  onMonth,
  onGoTo,
  tools,
  onReload,
  onGoTimings,
  onStatus,
  giving,
}: {
  view: GridView;
  unit: UnitRef;
  /** The week of the month this timetable is for (1 to 4), and the way to open another (2026-12-06). */
  week: number;
  onWeek: (week: number) => void;
  /** The month whose dates are shown ("2027-01-04"); kept by the page, so another week tab opens in the same month (2026-12-25, the owner: "week tab pe mahina wahi rakho"). */
  month: string;
  onMonth: (date: string) => void;
  /** Opens a week of a month (a teacher's leave named over the week). */
  onGoTo: (week: number, month: string) => void;
  tools: HTMLElement | null;
  onReload: () => Promise<unknown>;
  onGoTimings: () => void;
  onStatus?: (status: ClassWeekStatus | null) => void;
  giving: string | null;
}) {
  const { push } = useToast();
  const sure = useAsk();
  // The month whose dates the week tabs and the day headings show (the arrows move it; the timetables are the same every month).
  const shownDate = month;
  const setShownDate = onMonth;
  // A week whose dates are all over is shut: nothing of it is changed from here (2026-12-10). The week that is going on is open on every day
  // (2026-12-25, the owner: "is week ko change karna chahta hu jisse next month ke 3 week par bhi same chale"): a week is one timetable that
  // repeats every month, so its days gone by are no reason to shut it.
  // It goes on to its Sunday (2026-12-31): the page opens on it, so it is not shut on the Saturday or Sunday the school is closed.
  const weekOver = saved.days.length > 0 && weekDayIso(week, shownDate, 7) < todayInIndia();
  const isPast = (day: number) => weekOver && weekDayIso(week, shownDate, day) < todayInIndia();
  const structure = useGetStructureQuery().data?.data;
  // What the school calendar says about the days on screen (2026-12-25): one read for the year, as the Calendar page does (the cache is shared).
  const calendar = useGetCalendarQuery(yearRange(Number(shownDate.slice(0, 4)))).currentData?.data.items;
  const allSubjects = useGetSubjectsQuery("all").data?.data.items;
  // Week 1 and the weeks that are the same as it; on one of Weeks 2 to 4 among them, Save asks which weeks it is for (2026-12-31).
  const alike = [1, 2, 3, 4].filter((w) => w === 1 || !saved.weeks?.find((x) => x.week === w)?.own);
  const follows = week > 1 && !!saved.weeks && alike.includes(week);
  const [askingWeeks, setAskingWeeks] = useState<"stay" | "leave" | null>(null);
  const [resetWeek, { isLoading: resetting }] = useResetGridWeekMutation();
  const [freeTeacher] = useFreeTeacherMutation();
  const [resetGrid] = useResetGridMutation();
  const [save, { isLoading: saving }] = useSaveGridMutation();
  const [quickAdd] = useQuickAddSubjectsMutation();
  const [saveOneDay, { isLoading: givingDay }] = useSaveOneDayMutation();
  const [dayDates, setDayDates] = useState<string[]>([]);
  const [removeOneDay, { isLoading: takingDay }] = useRemoveOneDayMutation();

  // Subjects picked here that the class does not study yet: they work in the grid at once, and the server adds them to the class's list
  // when the timetable is saved (with the periods they were given).
  const [extras, setExtras] = useState<GridAllotment[]>([]);
  const view = useMemo(
    () => ({ ...saved, allotments: [...saved.allotments, ...extras.filter((e) => !saved.allotments.some((a) => a.subjectId === e.subjectId))] }),
    [saved, extras]
  );

  const [cells, setCells] = useState<GridCell[]>(saved.cells);
  // A saved lesson given to another teacher: the question "for how long?" being asked, and the answers that go with the next Save.
  const [asking, setAsking] = useState<TeacherAsk | null>(null);
  // "Only that day" refused because another class has the teacher that day through a one-day change: that change, to take back (2026-12-25).
  const [takeBackId, setTakeBackId] = useState<{ id: string; text: string } | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const [changes, setChanges] = useState<TeacherChange[]>([]);
  const [seen, setSeen] = useState(saved);
  // The period whose subject box is open (and the button it opens beside), and the period whose lesson window (teacher, room) is open.
  const [picking, setPicking] = useState<{ day: number; period: number } | null>(null);
  const [open, setOpen] = useState<{ day: number; period: number } | null>(null);
  const [copying, setCopying] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  // Same as Week 1 refused for some periods (2026-12-25): they are asked about.
  const [weekClashes, setWeekClashes] = useState<WeekClash[] | null>(null);
  const [editingPeriods, setEditingPeriods] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [clashes, setClashes] = useState<Map<string, string[]>>(new Map());
  const [failure, setFailure] = useState<string | null>(null);
  // The class teacher chosen here (the Class teacher button), until the page
  // reads the week again (the server then says the same). The week is not read again for it: lessons not saved yet would be thrown away.
  const [headChosen, setHeadChosen] = useState<{ id: string; name: string } | null | undefined>(undefined);

  // A Pre-Primary class's way (2026-12-03) and its helper teacher, as chosen here.
  const [style, setStyle] = useState(saved.style ?? "subjects");
  const [helperChosen, setHelperChosen] = useState<{ id: string; name: string } | null | undefined>(undefined);

  // What was saved changed (the answer to Save, Publish, a new list of subjects): the grid is that again, and a subject picked here is in
  // the class's list now (or was not kept).
  // The week is also read again whenever the school saves something (the live screens). Lessons being placed stay as they are unless
  // this week's own lessons or subjects are what changed.
  if (saved !== seen) {
    setSeen(saved);
    // The week as the server has it says who the class teacher is again.
    setHeadChosen(undefined);
    setHelperChosen(undefined);
    const unsaved = !sameGrid(cells, seen.cells) || style !== (seen.style ?? "subjects");
    const sameWeek = sameGrid(saved.cells, seen.cells) && subjectsOf(saved) === subjectsOf(seen);
    if (!(unsaved && sameWeek)) {
      setCells(saved.cells);
      setExtras([]);
      setChanges([]);
      setAsking(null);
            setClashes(new Map());
      setPicking(null);
      setStyle(saved.style ?? "subjects");
    }
  }

  const model = useMemo(() => buildModel(view), [view]);

  // A Pre-Primary class (2026-11-10): its class teacher takes it (`mother` in here: 2026-11-17 the Mother teacher box is gone, the Class teacher button is the one), and a subject may fill a whole day.
  const klass = structure?.classes.find((c) => c.id === unit.classId);
  const prePrimary = !!structure?.departments.some((d) => d.id === klass?.departmentId && isPrePrimaryName(d.name));
  const head = headChosen !== undefined ? headChosen : (saved.classTeacher ?? null);
  const mother = prePrimary ? (head?.id ?? null) : null;
  const motherName = mother ? (model.teachers.get(mother)?.name ?? head?.name ?? null) : null;
  // A small class has one thing a day (or two): the whole day is what a picked subject fills, until the toolbar says otherwise.
  const [spread, setSpread] = useState<Spread>("week");
  const motherWay = prePrimary && style === "mother";
  const helper = helperChosen !== undefined ? helperChosen : (saved.helper ?? null);
  const activeTeachers = view.teachers.filter((t) => t.isActive);
  const colors = useMemo(() => subjectColors(view), [view]);
  const accents = useMemo(() => subjectAccents(view), [view]);
  const dirty = !sameGrid(cells, view.cells) || (prePrimary && style !== (saved.style ?? "subjects"));
  const counts = useMemo(() => placedCounts(cells), [cells]);
  const total = view.stats.total;
  const filled = cells.length;
  const mine = useMemo(() => localProblems(model, cells), [model, cells]);
  const siblings = (structure?.classes.find((c) => c.id === unit.classId)?.sections ?? []).filter((s) => s.id !== unit.sectionId).map((s) => ({ id: s.id, name: s.name }));

  // Problems by period: what the screen can see at once, and what the server refused at the last Save.
  const problems = useMemo(() => {
    const all = new Map(mine);
    for (const [key, messages] of clashes) all.set(key, [...new Set([...(all.get(key) ?? []), ...messages])]);
    return all;
  }, [mine, clashes]);
  // The clashes the server refused the last Save for, in the order of the week.
  const clashList = [...clashes]
    .flatMap(([key, messages]) => {
      const [day, period] = key.split(":").map(Number);
      return messages.map((message) => ({ day, period, message }));
    })
    .sort((a, b) => a.day - b.day || a.period - b.period);
  // The server's full check is of what was saved: it stands for the grid while nothing has been changed since. Only what is to fix is said: what
  // is only worth a look (a subject short of its periods, two periods in a row) is not shown, nor ringed (2026-12-25, the owner: "school wale khud
  // check karke hi daalenge; lagta hai error ho").
  const errors = (dirty ? [] : view.issues).filter((i) => i.level === "error");

  // Leaving with changes that were not saved asks first: another page, another class.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && pageOf(currentLocation) !== pageOf(nextLocation));
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /**
   * A change by hand: it is the new grid, and what was said before about the old one is no longer true. The days that are over keep what they
   * have, whatever the change reaches; `everyDay` is "From now on", which is about the weeks to come.
   */
  function edit(next: GridCell[], everyDay = false) {
    setCells(everyDay ? next : [...next.filter((c) => !isPast(c.day)), ...cells.filter((c) => isPast(c.day))].sort((a, b) => a.day - b.day || a.period - b.period));
        setClashes(new Map());
    setFailure(null);
  }

  /** A period was clicked: its window (the subject, then the teacher) opens. */
  function openPeriod(day: number, period: number) {
    setNote(null);
    setPicking({ day, period });
  }

  /**
   * Puts a subject in a period and, when the period was empty, in that period of the other days that are empty too (`placeAcrossWeek`): a
   * double period takes the next one too, a choice puts all its subjects. One the class does not study yet
   * joins the grid's subjects at once (not saved until Save). A period that already has the subject is left as it is.
   */
  function put(subject: GridAllotment, day: number, period: number) {
    // A Pre-Primary class puts a subject in this period, that period of half the week or of the whole week (2026-12-25), in place of what was
    // there; the usual way is that period of every day that is still empty.
    if (!prePrimary && cellAt(cells, day, period)?.lessons.some((l) => l.subjectId === subject.subjectId)) return;
    const known = view.allotments.some((a) => a.subjectId === subject.subjectId);
    if (!known) setExtras((all) => [...all, subject]);
    const using = known ? model : buildModel({ ...view, allotments: [...view.allotments, subject] });
    const placing = prePrimary ? placeOnDays(using, cells, subject.subjectId, day, period, spread, mother) : placeAcrossWeek(using, cells, subject.subjectId, day, period, mother);
    setNote(placing.note);
    edit(placing.cells);
  }

  /**
   * The one Save button (2026-12-11: no drafts): the week as it is on screen is kept, and that is what students and teachers see. A refusal (a
   * clash the checks found) says why and keeps the changes on screen. Answers whether it was saved. `into`: the week it is kept in (Week 1's
   * timetable is also that of the weeks that are the same as it).
   */
  async function submit(into = week): Promise<boolean> {
    setFailure(null);
    if (dirty) {
      try {
        const sent = motherWay && mother ? allToMother(cells, mother) : cells;
        const answers = motherWay ? [] : standingChanges(changes, sent);
        const res = await save({ ...unit, ...(into > 1 ? { week: into } : {}), cells: sent, ...(prePrimary ? { style } : {}), ...(answers.length > 0 ? { changes: answers } : {}) }).unwrap();
        // The week as it was kept: a lesson of the main teacher no longer names them.
        setCells(res.data.cells);
        setChanges([]);
        // Kept in Week 1 while another week is on screen: that week is read again.
        if (into !== week) await onReload();
      } catch (err) {
        const e = getApiError(err);
        const found = new Map<string, string[]>();
        for (const d of Array.isArray(e?.details) ? (e.details as { path?: string; message?: string }[]) : []) {
          const match = /^d(\d+)p(\d+)$/.exec(d.path ?? "");
          if (match && d.message) found.set(cellKey(Number(match[1]), Number(match[2])), [...(found.get(cellKey(Number(match[1]), Number(match[2]))) ?? []), d.message]);
        }
        setClashes(found);
        setFailure(e?.message ?? "Could not save. Please try again.");
        return false;
      }
    }
    push("success", "Timetable saved");
    return true;
  }

  /**
   * Reset timetable (2026-12-25): the week, and the weeks ticked with it, are emptied or only lose their teachers (the subject list's main teachers
   * too), at once (`ResetService` on the server). What was not saved here is dropped. Answers why it failed, or null.
   */
  async function clearWeek(teachersOnly: boolean, alsoWeeks: number[]): Promise<string | null> {
    try {
      // One request (2026-12-25): this week and the weeks ticked with it; a week not ticked keeps what it has, and their one-day changes go too.
      const res = await resetGrid({ ...unit, week, alsoWeeks, teachersOnly }).unwrap();
      setCells(res.data.cells);
      setChanges([]);
      setClashes(new Map());
      setFailure(null);
      setNote(null);
      push("success", teachersOnly ? "Teachers removed" : "Timetable reset");
      return null;
    } catch (err) {
      return getApiError(err)?.message ?? "Could not reset. Please try again.";
    }
  }

  /** Save in the question asked on leaving: the page is left only when it worked; otherwise it stays and says why. */
  async function saveAndLeave(into = week) {
    if (await submit(into)) blocker.proceed?.();
    else blocker.reset?.();
  }

  /** The answer to "Save for which weeks?". */
  async function saveInto(into: number) {
    if (askingWeeks === "leave") await saveAndLeave(into);
    else await submit(into);
    setAskingWeeks(null);
  }

  /**
   * The Class teacher button of the toolbar kept someone as the class teacher, or took the class teacher away (null): the button said so to the
   * server already and to the person. The toolbar shows it at once, and in a Pre-Primary class, where the class teacher takes the whole class, a
   * new class teacher goes on the periods with no teacher (in place of the one there was), and with none the periods that had them have no teacher.
   */
  function headAssigned(teacher: { id: string; name: string } | null) {
    const before = mother;
    const beforeName = motherName;
    setHeadChosen(teacher);
    // Nobody helps the class they are the class teacher of (the server takes them off).
    if (teacher && teacher.id === helper?.id) setHelperChosen(null);
    if (!prePrimary) return;
    const changed = motherWay && teacher ? allToMother(cells, teacher.id) : applyMotherTeacher(model, cells, teacher?.id ?? null, before);
    if (!sameGrid(changed, cells)) {
      edit(changed);
      setNote(
        teacher
          ? `${teacher.name} is put on the periods that had no teacher. Press Save the timetable to keep them.`
          : `The periods that had ${beforeName ?? "the class teacher"} have no teacher now. Press Save the timetable to keep them.`
      );
    }
  }

  /** A subject of the school as the grid knows it: with no periods a week and no teacher, until the class's list says so. */
  const asAllotment = (subject: { id: string; name: string; code: string | null; category: GridAllotment["category"] }): GridAllotment => ({
    subjectId: subject.id,
    subjectName: subject.name,
    subjectCode: subject.code,
    category: subject.category,
    periodsPerWeek: 0,
    blockSize: 1,
    teacherId: null,
    group: null,
  });

  /** A subject picked in the box of a period: a usual one the school does not have yet is added to the school first. */
  async function choose(choice: SubjectChoice) {
    const at = picking;
    if (!at) return;
    if (choice.value.startsWith(PRESET_PREFIX)) return createSubject(choice.label);
    const inClass = view.allotments.find((a) => a.subjectId === choice.value);
    const school = allSubjects?.find((s) => s.id === choice.value);
    const subject = inClass ?? (school ? asAllotment(school) : undefined);
    // The box goes on to the teachers (2026-11-13): it stays beside the period with the subject in it (one subject a period, 2026-12-25).
    if (subject) put(subject, at.day, at.period);
  }

  /** A subject the school does not have yet (a usual one from the list, or one typed): it is added to the school's subjects, then put in the period. */
  async function createSubject(name: string) {
    const at = picking;
    const clean = name.trim().replace(/\s+/g, " ");
    if (!at || !clean) return;
    const known = allSubjects?.find((s) => s.name.toLowerCase() === clean.toLowerCase());
    if (known) {
      if (known.isActive) put(view.allotments.find((a) => a.subjectId === known.id) ?? asAllotment(known), at.day, at.period);
      else {
        setNote(`${known.name} is archived. Bring it back on the Subjects page to use it.`);
        setPicking(null);
      }
      return;
    }
    try {
      const { data } = await quickAdd([clean]).unwrap();
      const made = data.created[0];
      if (!made) setNote(`${clean} could not be added. Please try again.`);
      else {
        put(asAllotment(made), at.day, at.period);
        push("success", `${made.name} is added to your school's subjects`);
      }
    } catch (err) {
      setFailure(getApiError(err)?.message ?? "Could not add the subject. Please try again.");
      setPicking(null);
    }
  }

  /** A saved lesson is given to someone else: the school is asked for how long before anything changes. */
  function ask(question: TeacherAsk) {
    setAskError(null);
    setNote(null);
    setAsking(question);
  }

  /** The answer: one day is kept at once (the week is not changed); the others change the week and go with Save. */
  async function answer(scope: TeacherScope, topics: boolean, freeWeeks: number[] = [], dates: string[] = dayDates) {
    if (!asking) return;
    const { day, period, subjectId, teacherId, previousTeacherId } = asking;
    // The teacher has another class then in a week of its own that this answer reaches: taken out there first, when the school said so (2026-12-25).
    for (const w of freeWeeks) {
      try {
        await freeTeacher({ ...unit, week: w, day, period, teacherId }).unwrap();
      } catch (err) {
        setAskError(getApiError(err)?.message ?? "Could not do this. Please try again.");
        return;
      }
    }
    if (scope === "day") {
      setAskError(null);
      // The dates chosen in the question (2026-12-26: several at once), kept for "Keep them here".
      setDayDates(dates);
      try {
        await saveOneDay({ classId: unit.classId, sectionId: unit.sectionId, dates, period, subjectId, teacherId }).unwrap();
        push("success", `${model.teachers.get(teacherId)?.name ?? "The teacher"} takes it on ${dates.map(dayAndMonth).join(", ")}`);
        setAsking(null);
      } catch (err) {
        const e = getApiError(err);
        setAskError(e?.message ?? "Could not do this. Please try again.");
        const held = Array.isArray(e?.details) ? (e.details as { oneDayId?: string; message?: string }[]).find((d) => d.oneDayId) : undefined;
        setTakeBackId(held?.oneDayId ? { id: held.oneDayId, text: `${held.message ?? "Another class has them then"}: that class's period goes back to its own teacher that day.` } : null);
      }
      return;
    }
    const change: TeacherChange = { subjectId, teacherId, previousTeacherId, scope, topics: (scope === "period" || scope === "week" || scope === "all") && topics };
    // "From now on" replaces what was answered about this subject before.
    setChanges((all) => [...(scope === "always" ? all.filter((c) => c.subjectId !== subjectId) : all), change]);
    edit(scope === "always" ? giveEveryPeriod(cells, subjectId, teacherId) : changeLesson(cells, day, period, subjectId, { teacherId }), scope === "always");
    setAsking(null);
  }

  /** Keeps the teacher here that day: the other class's one-day change is taken back, then this one is made (2026-12-25). */
  async function keepForTheDay() {
    if (!takeBackId) return;
    try {
      await removeOneDay(takeBackId.id).unwrap();
    } catch (err) {
      setAskError(getApiError(err)?.message ?? "Could not do this. Please try again.");
      return;
    }
    setTakeBackId(null);
    await answer("day", false);
  }

  async function takeBackOneDay(id: string) {
    setFailure(null);
    try {
      await removeOneDay(id).unwrap();
      push("success", "Removed");
    } catch (err) {
      setFailure(getApiError(err)?.message ?? "Could not do this. Please try again.");
    }
  }

  /** Another week: not while this one has changes that are not saved (they would be lost). */
  function openWeek(next: number) {
    if (next === week) return;
    if (dirty) return setFailure("Save the timetable first, then open another week.");
    onWeek(next);
  }

  /** The week of a leave that is going on or still to come, on its first day from today. */
  function openLeave(at: { week: number; month: string }) {
    if (dirty && at.week !== week) return setFailure("Save the timetable first, then open another week.");
    setPicking(null);
    onGoTo(at.week, at.month);
  }

  /** This week gives its own timetable back and follows Week 1 again. */
  /**
   * Same as Week 1. When some periods cannot be (another class has a timetable of its own in this week and a teacher would be in two places), they
   * are asked about: keep them as they are and make the rest like Week 1, or nothing changes (2026-12-25, the owner).
   */
  async function followWeekOne() {
    setFailure(null);
    try {
      await resetWeek({ ...unit, week }).unwrap();
      push("success", `Week ${week} is the same as Week 1`);
    } catch (err) {
      const e = getApiError(err);
      const found: WeekClash[] = [];
      for (const d of Array.isArray(e?.details) ? (e.details as { path?: string; message?: string }[]) : []) {
        const match = /^d(\d+)p(\d+)$/.exec(d.path ?? "");
        if (match && d.message) found.push({ day: Number(match[1]), period: Number(match[2]), message: d.message.replace(/^Week \d cannot be the same as Week 1 here: /, "") });
      }
      if (e?.code === "TIMETABLE_CLASHES" && found.length > 0) setWeekClashes(found);
      else setFailure(e?.message ?? "Could not do this. Please try again.");
    }
  }

  /** All of the week like Week 1, the teachers kept here and taken out of the other classes then. Answers why it failed, or null. */
  async function followWeekOneKeepingTeachers(): Promise<string | null> {
    try {
      await resetWeek({ ...unit, week, keep: "teachers" }).unwrap();
      push("success", `Week ${week} is the same as Week 1. The other class's period is left empty.`);
      return null;
    } catch (err) {
      return getApiError(err)?.message ?? "Could not do this. Please try again.";
    }
  }

  /** The rest of the week like Week 1, the periods that clash as they are. Answers why it failed, or null. */
  async function followWeekOneKeeping(): Promise<string | null> {
    try {
      await resetWeek({ ...unit, week, keep: "clashes" }).unwrap();
      push("success", `Week ${week} is like Week 1, except the periods kept`);
      return null;
    } catch (err) {
      return getApiError(err)?.message ?? "Could not do this. Please try again.";
    }
  }

  // The weeks with a timetable of their own, read while a Week 1 teacher change is asked about (2026-12-25): what they have in that period, and
  // whether the new teacher has another class then there.
  const ownOthers = week === 1 || follows ? [2, 3, 4].filter((w) => saved.weeks?.find((x) => x.week === w)?.own) : [];
  const askingOwn = (w: number) => !asking || !ownOthers.includes(w);
  const own2 = useGetGridQuery({ ...unit, week: 2 }, { skip: askingOwn(2) }).data?.data;
  const own3 = useGetGridQuery({ ...unit, week: 3 }, { skip: askingOwn(3) }).data?.data;
  const own4 = useGetGridQuery({ ...unit, week: 4 }, { skip: askingOwn(4) }).data?.data;
  const ownNotes: OwnWeekNote[] = asking
    ? ownOthers.map((w) => {
        const there = { 2: own2, 3: own3, 4: own4 }[w];
        const cell = there ? cellAt(there.cells, asking.day, asking.period) : undefined;
        const main = (l: Lesson) => l.teacherId ?? there?.allotments.find((a) => a.subjectId === l.subjectId)?.teacherId ?? null;
        const now = cell && there ? cell.lessons.map((l) => [there.allotments.find((a) => a.subjectId === l.subjectId)?.subjectName, there.teachers.find((t) => t.id === main(l))?.name].filter(Boolean).join(" · ")).join(", ") : null;
        const clash = there?.busy.find((b) => b.teacherId === asking.teacherId && b.day === asking.day && b.period === asking.period);
        const name = model.teachers.get(asking.teacherId)?.name ?? "This teacher";
        return { week: w, now, busy: clash ? `${name} is teaching ${clash.where} (${clash.subjectName}) then` : null };
      })
    : [];

  // The weeks that follow Week 1 (they have no timetable of their own): a Week 1 change reaches them too (2026-12-25).

  const openCell = open ? cells.find((c) => c.day === open.day && c.period === open.period) : undefined;
  const noTiming = view.days.length === 0;
  // What the box of a period offers: the class's subjects first, then the school's other subjects, then the usual ones the school does not
  // have yet (added when picked).
  const choices = useMemo(() => subjectChoices({ allotments: view.allotments, school: allSubjects ?? [], presets: SUBJECT_PRESETS, placed: counts }), [view.allotments, allSubjects, counts]);
  // What a day of a Mother teacher week can be given: the class's subjects, then the school's other subjects in use.
  const daySubjects = [
    ...view.allotments.map((a) => ({ value: a.subjectId, label: a.subjectName })),
    ...(allSubjects ?? []).filter((x) => x.isActive && !view.allotments.some((a) => a.subjectId === x.id)).map((x) => ({ value: x.id, label: x.name })),
  ];
  const pickingSlot = picking ? view.days.find((d) => d.day === picking.day)?.slots.find((x) => x.period === picking.period) : undefined;
  const pickingCell = picking ? cellAt(cells, picking.day, picking.period) : undefined;
  // One lesson: its teacher is picked in the box. Several (a choice): each has a teacher, so that stays in the window.
  const pickingLesson = pickingCell?.lessons.length === 1 ? pickingCell.lessons[0] : undefined;
  // The period's teacher has another class then (2026-12-25): said in its window, with the way to keep them here.
  const pickingTeacher = pickingLesson ? teacherOf(model, pickingLesson) : null;
  const pickingTeacherName = pickingTeacher ? (model.teachers.get(pickingTeacher)?.name ?? null) : null;
  const pickingClash = picking && pickingTeacher && pickingTeacherName ? (problems.get(cellKey(picking.day, picking.period)) ?? []).find((m) => m.includes(pickingTeacherName) && m.includes("is teaching")) : undefined;
  /** Keeps the period's teacher here: the other classes' lessons that have them then are taken out. Answers why it failed, or null. */
  async function keepTeacherHere(): Promise<string | null> {
    if (!picking || !pickingTeacher) return null;
    const { day, period } = picking;
    try {
      const res = await freeTeacher({ ...unit, week, day, period, teacherId: pickingTeacher }).unwrap();
      const where = [...new Set(res.data.taken.map((t) => `${t.label}${t.week > 1 ? ` (Week ${t.week})` : ""}`))].join(", ");
      setClashes((all) => {
        const next = new Map(all);
        next.delete(cellKey(day, period));
        if (next.size === 0) setFailure(null);
        return next;
      });
      setPicking(null);
      push("success", `${pickingTeacherName} is taken out of ${where}. Save the timetable now.`);
      return null;
    } catch (err) {
      return getApiError(err)?.message ?? "Could not do this. Please try again.";
    }
  }
  // No teacher in the school at all: said under the count of periods.
  const noTeacher = activeTeachers.length === 0 && !mother;
  // The subjects of "Subjects this week": those given periods a week, and any other that has a lesson in the week.
  // The subjects of the week on screen: the class's list and any put in (not saved yet); one nobody teaches has no teacher of its own nor on any lesson.
  const subjectIds = [...new Set([...view.allotments.map((a) => a.subjectId), ...cells.flatMap((c) => c.lessons.map((l) => l.subjectId))])];
  const withoutTeacher = subjectIds.filter((id) => !view.allotments.find((a) => a.subjectId === id)?.teacherId && !cells.some((c) => c.lessons.some((l) => l.subjectId === id && teacherOf(model, l)))).length;
  useEffect(() => {
    onStatus?.({ dirty, filled, total, noTeacher, subjects: subjectIds.length, withoutTeacher });
  }, [onStatus, dirty, filled, total, noTeacher, subjectIds.length, withoutTeacher]);
  useEffect(() => () => onStatus?.(null), [onStatus]);

  // The class's teachers on leave now or later (2026-12-31): the page opens on the week going on, and the leave may be in another.
  const leavesAhead = (saved.leaves?.spans ?? [])
    .filter((s) => s.to >= todayInIndia())
    .map((s) => ({ ...s, at: weekTabOf(s.from > todayInIndia() ? s.from : todayInIndia()) }));

  return (
    <div className="space-y-4">
      {/* The class's name, its year and where its timetable stands are the page's header card (ClassTimetables). */}
      <p className="hidden text-lg font-bold print:block">
        {view.unit.label} · {view.unit.academicYear.name}
      </p>

      {/* The class's buttons, in the one line of the page beside the box of the class (2026-12-04, user: "ek hi line mein filter rakho; Periods & time
          aur class teacher alag tab mein mat rakho"): how a Pre-Primary class is taught, then the class teacher, the periods and time, and the copy. */}
      {tools &&
        createPortal(
          <>
            {/* The month of the week's dates, after the class's box; Week 1 to 4 are a row of tabs over the week (2026-12-25). */}
            {saved.weeks && <MonthArrows shown={shownDate} onShown={(date) => (setShownDate(date), setPicking(null))} />}
            {prePrimary && !noTiming && (
              <div role="radiogroup" aria-label="How this class is taught" className="inline-flex whitespace-nowrap rounded-xl border border-border bg-surface p-1 @6xl:shrink-0">
                {([["mother", "Mother teacher"], ["subjects", "Subject teachers"]] as const).map(([value, text]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={style === value}
                    onClick={() => {
                      setStyle(value);
                      setPicking(null);
                                            setNote(null);
                      setFailure(null);
                    }}
                    className={cn("cursor-pointer rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20", style === value ? "bg-primary text-white" : "text-foreground-muted hover:text-foreground")}
                  >
                    {text}
                  </button>
                ))}
              </div>
            )}
            <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 @6xl:flex-nowrap">
              {/* Who the class teacher is (2026-11-17): with none it says Add class teacher, with one it says who, and a click changes them. In a
                  Pre-Primary class they also take the periods that have no teacher. */}
              <ClassTeacherButton classId={unit.classId} sectionId={unit.sectionId} label={view.unit.label} current={head} look="button" onAssigned={headAssigned} />
              <Button variant="outline" onClick={() => setEditingPeriods(true)} disabled={dirty} title={dirty ? "Save the timetable first" : "When this class comes and goes, and its periods"}>
                <Clock3 className="size-4" aria-hidden />
                <span className="@6xl:@max-7xl:sr-only">Periods & time</span>
              </Button>
              {/* Preview timetable (2026-12-25, the owner: right of Periods & time): the class's timetable as the school puts it up, with no dates. */}
              <Button variant="outline" onClick={() => setPreviewing(true)} disabled={dirty || noTiming} title={dirty ? "Save the timetable first" : "The timetable to print and put up"}>
                <Eye className="size-4" aria-hidden />
                <span className="@6xl:@max-7xl:sr-only">Preview timetable</span>
              </Button>
              {siblings.length > 0 && (
                <Button variant="outline" onClick={() => setCopying(true)} disabled={dirty || !view.exists || view.cells.length === 0} title={dirty ? "Save first" : siblings.map((x) => x.name).join(", ")}>
                  <Copy className="size-4" aria-hidden />
                  <span className="@6xl:@max-7xl:sr-only">Copy to other sections</span>
                </Button>
              )}
            </div>
          </>,
          tools
        )}

      {/* Week 1 to 4 across the whole width over the week, each tab in two lines (2026-12-25, the owner). */}
      {saved.weeks && <WeekTabs week={week} weeks={saved.weeks} shown={shownDate} onWeek={openWeek} />}

      {leavesAhead.length > 0 && (
        <section aria-label="Teachers on leave" className="flex flex-wrap items-center gap-2 text-sm print:hidden">
          <h3 className="font-bold text-foreground">On leave</h3>
          {leavesAhead.map((s) => {
            const at = s.at;
            const text = `${s.name} · ${dayRange(s.from, s.to)}`;
            return at ? (
              <Button key={`${s.teacherId}-${s.from}`} variant="outline" size="sm" onClick={() => openLeave(at)}>
                {text}
              </Button>
            ) : (
              <Badge key={`${s.teacherId}-${s.from}`} tone="warning">
                {text}
              </Badge>
            );
          })}
        </section>
      )}

      {noTiming ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <span aria-hidden className="flex size-11 items-center justify-center rounded-2xl bg-warning-soft text-warning">
            <Clock3 className="size-5" />
          </span>
          <p className="text-sm font-semibold text-foreground">This class has no school timing yet, so it has no periods.</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button onClick={() => setEditingPeriods(true)}>
              <ListOrdered className="size-4" aria-hidden />
              Set periods & time
            </Button>
            <Button variant="outline" onClick={onGoTimings}>
              Set the school timings
            </Button>
          </div>
        </Card>
      ) : (
        <div className="min-w-0 space-y-4">
          {note && (
            <p role="status" aria-label="A note" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning print:hidden">
              {note}
            </p>
          )}
          {/* Why Save was refused (2026-12-25, the owner: one long red line looked as if the whole week was wrong): with clashes, how many periods,
              then each one by its day and period; the periods themselves carry a small "Clash" tag. */}
          {failure && (
            <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft/50 px-4 py-2.5 text-sm text-danger">
              {clashList.length > 0 ? (
                <>
                  <p className="font-semibold">
                    Not saved: {clashList.length === 1 ? "1 period clashes" : `${clashList.length} periods clash`}. Change {clashList.length === 1 ? "it" : "them"} and save again.
                  </p>
                  <ul aria-label="Clashes" className="mt-1 space-y-0.5 text-[13px]">
                    {clashList.map((c) => (
                      <li key={`${c.day}:${c.period}:${c.message}`}>
                        <strong>
                          {DAY_NAMES[c.day]}, Period {c.period}:
                        </strong>{" "}
                        {c.message}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="font-medium">{failure}</p>
              )}
            </div>
          )}

          {motherWay ? (
            <MotherWeek
              isPast={isPast}
              awayOn={(day) => [...new Set((saved.leaves?.periods ?? []).filter((l) => l.date === weekDayIso(week, shownDate, day)).map((l) => l.name))].map((name) => `${name} on leave · ${weekDayDate(week, shownDate, day)}`)}
              unit={unit}
              view={view}
              model={model}
              cells={cells}
              subjects={daySubjects}
              mother={mother ? { id: mother, name: motherName ?? "" } : null}
              helper={helper}
              onMother={headAssigned}
              onHelper={setHelperChosen}
              onCells={(next, subjectIds) => {
                const added = subjectIds.flatMap((id) => {
                  if (view.allotments.some((a) => a.subjectId === id)) return [];
                  const school = allSubjects?.find((x) => x.id === id);
                  return school ? [asAllotment(school)] : [];
                });
                if (added.length > 0) setExtras((all) => [...all, ...added]);
                setNote(null);
                edit(next);
              }}
            />
          ) : (
            <GridTable view={view} dateOf={(day) => weekDayDate(week, shownDate, day)} notesOf={(day) => eventsOnDay(calendar ?? [], weekDayIso(week, shownDate, day)).map((e) => ({ title: e.title, holiday: e.kind === "holiday" }))} isPast={isPast} leaveOf={(day, period, subjectId, teacherId) => leaveOfLesson(saved.leaves?.periods, weekDayIso(week, shownDate, day), period, subjectId, teacherId)} model={model} cells={cells} colors={colors} accents={accents} problems={problems} openKey={picking ? cellKey(picking.day, picking.period) : null} onCell={openPeriod} />
          )}

          {/* Under the week: who sees it, Not saved and the one Save. "Empty the whole week" was taken away 2026-12-11. The line over
              the week was taken away (2026-11-23). "Fill the empty periods" was taken away 2026-12-07 (owner: "ye button hatao"): periods are put in by hand. */}
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="min-w-0 space-y-1">
              <p className="flex items-center gap-1.5 text-sm font-medium text-success">
                <CircleCheck className="size-4 shrink-0" aria-hidden />
                Students and teachers see the timetable once you save it.
              </p>
              {noTeacher && <p className="text-xs font-medium text-warning">No teacher available in your school</p>}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {/* "Put <class teacher> on N periods with no teacher" was taken away 2026-12-25 (owner: "essa koe button t do"). Reset timetable
                  (named by the owner) sits here beside Save, not in the toolbar (2026-12-25): the week starts again, or only its teachers; it asks first. */}
              {dirty && <Badge tone="warning">Not saved</Badge>}
              <Button variant="outline" onClick={() => setClearing(true)} disabled={!cells.some((c) => !isPast(c.day))} title={cells.some((c) => !isPast(c.day)) ? "Empty this week, or take its teachers away" : "Nothing to reset"}>
                <Eraser className="size-4" aria-hidden />
                Reset timetable
              </Button>
              {/* Same as Week 1 (2026-12-25, the owner: between Reset timetable and Save): only for a week that really differs from Week 1. */}
              {week > 1 && saved.weeks?.find((w) => w.week === week)?.own && (
                <Button variant="outline" onClick={() => sure.ask({ say: `The own timetable of Week ${week} will be removed. It follows Week 1 again.`, yes: "Yes, same as Week 1", danger: true }, followWeekOne)} disabled={resetting} title="Take this week's own timetable away; it follows Week 1 again">
                  <Undo2 className="size-4" aria-hidden />
                  Same as Week 1
                </Button>
              )}
              <Button onClick={() => (follows ? setAskingWeeks("stay") : void submit())} loading={saving} disabled={!dirty} title={!dirty ? "Everything is saved" : undefined}>
                {!saving && <Save className="size-4" aria-hidden />}
                Save the timetable
              </Button>
            </div>
          </div>

          {!!saved.oneDay?.length && (
            <Card className="space-y-2 p-4 print:hidden">
              <h3 className="text-sm font-bold text-foreground">Only for one day</h3>
              <ul className="space-y-1.5" aria-label="Only for one day">
                {saved.oneDay.map((o) => {
                  const text = `${dayAndMonth(o.date)} · Period ${o.period} · ${model.allotments.get(o.subjectId)?.subjectName ?? "A subject"} · ${o.teacher.name}`;
                  return (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 text-sm text-foreground">
                      <span>{text}</span>
                      <Button variant="ghost" size="sm" disabled={takingDay} aria-label={`Remove ${text}`} onClick={() => sure.ask({ say: `${text} will be removed.`, yes: "Yes, remove", danger: true }, () => takeBackOneDay(o.id))}>
                        Remove
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          {errors.length > 0 && (
            <Card className="space-y-2 p-4 print:hidden" aria-label="Checks">
              <h3 className="text-sm font-bold text-foreground">Checks</h3>
              <ul className="space-y-1.5" aria-label="To fix">
                {errors.map((i, n) => (
                  <li key={`e${n}`} className="flex items-start gap-1.5 text-sm text-danger">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>
                      {placeOf(i) && <strong>{placeOf(i)}: </strong>}
                      {i.message}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {picking && pickingSlot && (
        <PeriodPicker
          key={cellKey(picking.day, picking.period)}
          title={`${DAY_NAMES[picking.day]}, ${pickingSlot.label}`}
          times={`${clock12(pickingSlot.start)} to ${clock12(pickingSlot.end)}`}
          choices={choices}
          dotOf={(subjectId) => accents.get(subjectId)?.dot}
          current={pickingCell?.lessons.map((l) => l.subjectId) ?? []}
          teacherName={(id) => (id ? (model.teachers.get(id)?.name ?? null) : null)}
          trouble={(choice) => teacherTrouble(model, choice.teacherId, picking.day, picking.period)}
          onChoose={choose}
          onCreate={createSubject}
          spread={prePrimary ? { value: spread, onChange: setSpread } : undefined}
          clash={pickingClash && pickingTeacherName ? { message: pickingClash, teacherName: pickingTeacherName, onKeep: keepTeacherHere } : null}
          teachers={pickingLesson ? { subjectId: pickingLesson.subjectId, subjectName: model.allotments.get(pickingLesson.subjectId)?.subjectName ?? "this subject", choices: teacherChoices(model, pickingLesson.subjectId, picking.day, picking.period, pickingLesson.teacherId, mother, giving) } : undefined}
          onTeacher={(teacherId) => {
            if (!pickingLesson) return;
            // A Pre-Primary class (2026-12-25): the teacher goes as far as the subject did, this period, half the week or the whole week.
            const wide = prePrimary && spread !== "period";
            const savedTeacher = wide ? null : savedTeacherOf(model, saved.cells, picking.day, picking.period, pickingLesson.subjectId);
            const question = wide ? null : teacherQuestion(model, saved.cells, changes, picking.day, picking.period, pickingLesson.subjectId, teacherId);
            if (question) ask(question);
            else if (prePrimary) {
              const placing = teacherOnDays(model, cells, picking.day, picking.period, pickingLesson.subjectId, teacherId, spread);
              setNote(placing.note);
              edit(placing.cells);
            } else if (savedTeacher) {
              // A saved lesson that has a teacher is changed by itself.
              edit(teacherOnRange(model, cells, picking.day, picking.period, pickingLesson.subjectId, teacherId, "period"));
            } else {
              // Like the subject, the teacher goes on that period of every day that has it (a day that already has a teacher keeps them): one pick fills the week, a click on a period changes it.
              const placing = teacherAcrossWeek(model, cells, picking.day, picking.period, pickingLesson.subjectId, teacherId);
              setNote(placing.note);
              edit(placing.cells);
            }
            setPicking(null);
          }}
          onEditLesson={
            pickingCell
              ? () => {
                  setOpen(picking);
                  setPicking(null);
                }
              : undefined
          }
          onTakeOut={
            pickingCell
              ? () => {
                  edit(clearCell(cells, picking.day, picking.period));
                  setPicking(null);
                }
              : undefined
          }
          // Only closes this period's box: when another period is clicked, the box beside the old one reports its going away (the browser
          // sends it a blur) after the new one was asked for, and that must not close the new one.
          onClose={() => setPicking((now) => (now?.day === picking.day && now.period === picking.period ? null : now))}
        />
      )}
      {open && openCell && (
        <LessonDialog
          view={view}
          model={model}
          cell={openCell}
          onClose={() => setOpen(null)}
          onTakeOut={() => {
            edit(clearCell(cells, open.day, open.period));
            setOpen(null);
          }}
          onDone={(lessons: Lesson[]) => {
            // One lesson given to another teacher is asked about (the room is changed either way); subjects side by side are simply changed.
            const only = lessons.length === 1 ? lessons[0] : undefined;
            const question = only && only.teacherId !== openCell.lessons[0]?.teacherId ? teacherQuestion(model, saved.cells, changes, open.day, open.period, only.subjectId, only.teacherId) : null;
            let next = cells;
            for (const l of lessons) next = changeLesson(next, open.day, open.period, l.subjectId, { ...(question ? {} : { teacherId: l.teacherId }), room: l.room });
            edit(next);
            setOpen(null);
            if (question) ask(question);
          }}
        />
      )}
      {asking && (
        <TeacherChangeDialog
          teacherName={model.teachers.get(asking.teacherId)?.name ?? "This teacher"}
          subjectName={model.allotments.get(asking.subjectId)?.subjectName ?? "this subject"}
          mainName={model.teachers.get(asking.mainTeacherId)?.name ?? null}
          classId={unit.classId}
          classLabel={view.unit.label}
          periodText={`${DAY_NAMES[asking.day]}, ${view.days.find((d) => d.day === asking.day)?.slots.find((s) => s.period === asking.period)?.label ?? `Period ${asking.period}`}`}
          ownWeeks={ownNotes}
          dates={view.status === "published" ? periodDates(week, shownDate, asking.day, todayInIndia()) : []}
          startOn={oneDayDate(week, shownDate, asking.day, todayInIndia())}
          given={(saved.oneDay ?? []).filter((o) => o.period === asking.period).map((o) => ({ date: o.date, teacherName: o.teacher.name, mine: o.teacher.id === asking.teacherId }))}
          busy={givingDay}
          error={askError}
          onChoose={(scope, freeWeeks, chosen) => void answer(scope, false, freeWeeks, chosen)}
          takeBack={takeBackId ? { text: takeBackId.text, onKeep: () => void keepForTheDay() } : null}
          onClose={() => {
            setAsking(null);
            setTakeBackId(null);
          }}
        />
      )}
      {editingPeriods && (
        <ClassTimingDialog
          classId={unit.classId}
          className={view.unit.className}
          allSections={unit.sectionId !== null}
          onClose={() => setEditingPeriods(false)}
          onSaved={() => void onReload()}
          onGoTimings={() => {
            setEditingPeriods(false);
            onGoTimings();
          }}
        />
      )}
      {clearing && <ClearWeekDialog label={`${view.unit.label}, Week ${week}`} week={week} weeks={[1, 2, 3, 4].filter((w) => w !== week)} teachersToo={!motherWay} onClear={clearWeek} onClose={() => setClearing(false)} />}
      {previewing && <MonthPreview unit={unit} label={view.unit.label} classTeacher={head?.name ?? null} week={week} weeks={saved.weeks} onClose={() => setPreviewing(false)} />}
      {sure.dialog}
      {weekClashes && <SameAsWeekOneDialog week={week} clashes={weekClashes} onKeep={followWeekOneKeeping} onKeepTeachers={followWeekOneKeepingTeachers} onClose={() => setWeekClashes(null)} />}
      {copying && <CopyDialog unit={unit} siblings={siblings} weekOne={week > 1 && !follows} onClose={() => setCopying(false)} />}
      {blocker.state === "blocked" && !askingWeeks && <SaveLeaveDialog label={view.unit.label} busy={saving} onSave={() => (follows ? setAskingWeeks("leave") : void saveAndLeave())} onLeave={() => blocker.proceed()} onClose={() => blocker.reset()} />}
      {askingWeeks && (
        <SaveWeeksDialog
          label={view.unit.label}
          week={week}
          weeks={alike}
          busy={saving}
          onSave={(into) => void saveInto(into)}
          onClose={() => {
            setAskingWeeks(null);
            if (blocker.state === "blocked") blocker.reset();
          }}
        />
      )}
    </div>
  );
}

const subjectsOf = (week: { allotments: { subjectId: string }[] }) => week.allotments.map((a) => a.subjectId).sort().join();

/**
 * One class's (or section's) week inside Timetable > Class timetables: what it studies (edited here), the week as a table with the
 * subjects to put in it, the program's help in filling it, the checks, Save. Everything done in the grid stays on the screen
 * until "Save the timetable" (one request); the server checks it again and refuses a clash.
 */
export function ClassWeek({
  unit,
  tools,
  onGoTimings,
  onStatus,
  giving = null,
}: {
  unit: UnitRef;
  /** The place in the page's line of tools where the class's buttons go (2026-12-04). */
  tools: HTMLElement | null;
  onGoTimings: () => void;
  onStatus?: (status: ClassWeekStatus | null) => void;
  /** The teacher a class is being assigned to (Assign class on their page): offered first for every period. */
  giving?: string | null;
}) {
  // The week of the month being edited (2026-12-06): the one the address names (`?week=2`, the link of a clash), else the week going on
  // (2026-12-31, the owner); another class starts on the week going on again.
  const [params] = useSearchParams();
  const [picked, setPicked] = useState(() => ({ unit: unitTag(unit), ...openingWeek(params.get("week"), todayInIndia()) }));
  // The month stays when another week tab is opened.
  const { week, month } = picked.unit === unitTag(unit) ? picked : openingWeek(null, todayInIndia());
  const res = useGetGridQuery({ ...unit, ...(week > 1 ? { week } : {}) });
  // While another week is read the one on screen stays (dimmed) instead of a blank page; another class is never shown under this one.
  const shown = res.data?.data;
  const sameClass = !!shown && shown.unit.classId === unit.classId && (shown.unit.sectionId ?? null) === unit.sectionId;
  const view = res.currentData?.data ?? (sameClass ? shown : undefined);
  const changing = !!view && res.isFetching && res.currentData === undefined;

  if (res.error && !view) {
    return (
      <Card className="flex flex-col items-center gap-3 py-12 text-center">
        <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load this timetable."}</p>
        <Button variant="outline" onClick={() => res.refetch()}>
          Try again
        </Button>
      </Card>
    );
  }
  if (!view) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-10 w-72 rounded-xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }
  return (
    <div className={cn("transition-opacity duration-150", changing && "pointer-events-none opacity-50")} aria-busy={changing || undefined}>
      <Workspace key={view.week ?? 1} view={view} unit={unit} week={week} onWeek={(next) => setPicked({ unit: unitTag(unit), week: next, month })} month={month} onMonth={(date) => setPicked({ unit: unitTag(unit), week, month: date })} onGoTo={(next, date) => setPicked({ unit: unitTag(unit), week: next, month: date })} tools={tools} onReload={() => Promise.resolve(res.refetch())} onGoTimings={onGoTimings} onStatus={onStatus} giving={giving} />
    </div>
  );
}
