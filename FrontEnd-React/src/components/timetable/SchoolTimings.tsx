import { useEffect, useMemo, useRef, useState } from "react";
import { useBlocker, useSearchParams } from "react-router";
import { ArrowRight, CalendarDays, Check, Clock3, Info, Landmark, Presentation, Save, Send, Star, Trash2, TriangleAlert, UsersRound } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { DAY_SHORT, DAY_NAMES } from "../../constants/timetable";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useGetSchedulesQuery, useGetSpecialDaysQuery, useSaveSchoolDayMutation } from "../../redux/api/timetableApi";
import { getApiError } from "../../utils/apiErrors";
import { classOwnTimings, periodCount, schoolEnd } from "../../utils/classWeek";
import { clock12 } from "../../utils/exams";
import { cn } from "../../utils/helpers";
import { deptRows, deptSummary, storedSetup } from "../../utils/departmentDay";
import { WEEK_DAYS, daySummary, followSchool, mainTiming, moveStart, readWeek, setupOf, usualDays, weekBody, weekProblems, type DayMode, type WeekPlan } from "../../utils/schoolWeek";
import { clockToMinutes, generateDay, type DaySetup } from "../../utils/timings";
import { showProblem } from "../../utils/showFirstProblem";
import type { ClassItem, DepartmentItem, LostPeriods, Schedule, SchoolDayInput, Slot, SpecialDay, TimingClash } from "../../types";
import { lostPeriodsOf } from "../../utils/lostPeriods";
import { StudentFormHeader } from "../students/StudentFormHeader";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Button, quietButtonClass } from "../ui/Button";
import { Card } from "../ui/Card";
import { PageTabs } from "../ui/PageTabs";
import { TabPanel } from "../ui/TabPanel";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { DayFields } from "./DayFields";
import { DepartmentTimingDialog } from "./DepartmentTimingDialog";
import { ClassTimingsCard, DepartmentTimingsCard, type DepartmentRow } from "./GroupTimings";
import { ClassOwnTimingDialog } from "./ClassOwnTimingDialog";
import { UseSchoolTimingModal } from "./UseSchoolTimingModal";
import { useFooterSlot } from "../layout/FooterSlot";
import { FixedSaveBar } from "./FixedSaveBar";
import { DayBar, DayFigures } from "./TimingParts";
import { SpecialDayDialog, SpecialDaysCard } from "./SpecialDays";
import { TeacherTimingsCard } from "./TeacherTimings";
import { TimingClashList } from "./TimingClashList";
import { useClashesLeft } from "./useClashesLeft";
import { timingClashTotal, timingClashes } from "../../utils/timingClashes";


/** The page's title, its one line under it, and the trail; `status` at the right (Saved / Unsaved changes). */
function Header({ status }: { status?: React.ReactNode }) {
  return (
    <StudentFormHeader
      title="School timings"
      subtitle="Set when your school starts, ends and takes breaks. Every class follows this, unless you give a class or department its own timing."
      crumbs={[{ label: "Dashboard", to: "/dashboard" }]}
      actions={status}
    />
  );
}

/** "Saved · 2:51 PM" (green) when nothing waits to be saved; "Unsaved changes" (amber) when something does. */
function SavedPill({ dirty, savedAt }: { dirty: boolean; savedAt: string | null }) {
  const saved = savedAt ? `Saved · ${savedAt}` : "Saved";
  return dirty ? (
    <span role="status" aria-label="Unsaved changes" className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 text-xs font-bold text-warning ring-1 ring-inset ring-warning/30">
      <span aria-hidden className="size-1.5 rounded-full bg-warning" />
      Unsaved changes
    </span>
  ) : (
    <span role="status" aria-label={saved} className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success ring-1 ring-inset ring-success/30">
      <span aria-hidden className="size-1.5 rounded-full bg-success" />
      {saved}
    </span>
  );
}

/** The time now in India, as the page says it ("2:51 PM"). */
const nowIn12 = () => clock12(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));

/** What was changed in the school's week, in a few words ("Lunch time was updated", "Periods and Lunch time were updated"). */
function whatChanged(before: WeekPlan, after: WeekPlan, isNew: boolean): string {
  if (isNew) return "The school's first timing";
  const a = before.usual;
  const b = after.usual;
  const parts = [
    a.start !== b.start && "School start",
    (a.arrivalMinutes ?? 0) !== (b.arrivalMinutes ?? 0) && "Classes start",
    (a.periodMinutes !== b.periodMinutes || JSON.stringify(a.periodLengths) !== JSON.stringify(b.periodLengths)) && "Period length",
    a.periods !== b.periods && "Periods",
    a.assemblyMinutes !== b.assemblyMinutes && "Assembly",
    (a.lunchStart !== b.lunchStart || a.lunchEnd !== b.lunchEnd) && "Lunch time",
    (a.breakStart !== b.breakStart || a.breakEnd !== b.breakEnd) && "Short break",
    JSON.stringify(before.days) !== JSON.stringify(after.days) && "Days of the week",
  ].filter((p): p is string => typeof p === "string");
  if (parts.length === 0) return "The school's timing was updated";
  if (parts.length === 1) return `${parts[0]} was updated`;
  return `${parts.slice(0, 2).join(" and ")}${parts.length > 2 ? ` and ${parts.length - 2} more` : ""} were updated`;
}

/** The week in a window ("Preview week"): each day with school as its bar, the others as a holiday. */
function PreviewWeekModal({ plan, onClose }: { plan: WeekPlan; onClose: () => void }) {
  return (
    <AppModal
      title="This week"
      icon={CalendarDays}
      size="lg"
      onClose={onClose}
      footer={
        <HeroButton variant="primary" onPress={onClose}>
          Close
        </HeroButton>
      }
    >
      <ul aria-label="The week, day by day" className="space-y-3">
        {WEEK_DAYS.map((d) => {
          const setup = setupOf(plan, d);
          return (
            <li key={d} className="space-y-1.5 rounded-xl border border-border p-3">
              <p className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-bold text-foreground">{DAY_NAMES[d]}</span>
                <span className="text-xs text-foreground-muted">{setup ? daySummary(setup) : "Holiday"}</span>
              </p>
              {setup && <DayBar name={`${DAY_NAMES[d]} preview`} slots={generateDay(setup).slots} />}
            </li>
          );
        })}
      </ul>
    </AppModal>
  );
}

/**
 * Days of the week (2026-11-22, the reference pictures): a pill for each day, dark when the school runs that day (a click turns it into a
 * holiday, and back). Every school day has the same timing (2026-12-24, the owner: no "Set different Saturday timing"; a short Saturday is
 * made by leaving its last periods empty in the timetable).
 */
function WeekDays({ plan, endOf, setMode }: { plan: WeekPlan; /** When the school ends that day: with its last class. */ endOf: (day: number) => string | null; setMode: (day: number, mode: DayMode) => void }) {
  const open = WEEK_DAYS.filter((d) => plan.days[d].mode !== "off");
  const line = `${open.length}-day week · every day has the same timing`;

  return (
    <Card className="space-y-4 p-5">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-section-heading">Days of the week</h2>
        <p className="text-sm text-foreground-muted">{line}</p>
      </div>

      <div role="group" aria-label="School days" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {WEEK_DAYS.map((d) => {
          const on = plan.days[d].mode !== "off";
          const setup = setupOf(plan, d);
          const slots = setup ? generateDay(setup).slots : [];
          const hours = on && slots.length > 0 ? `${clock12(slots[0].start)}–${clock12(endOf(d) ?? slots[slots.length - 1].end)}` : "Holiday";
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={DAY_NAMES[d]}
              title={on ? `${DAY_NAMES[d]}: school` : `${DAY_NAMES[d]}: holiday`}
              onClick={() => setMode(d, on ? "off" : "usual")}
              className={cn(
                // Plainly chosen or not (2026-12-25, owner: "lagna chahiye ki clicked hai"): a school day is filled with a tick, a holiday is dashed.
                "relative flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-2 py-2.5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25",
                on ? "border-primary bg-primary text-white hover:bg-primary-deep" : "border-dashed border-border bg-surface text-foreground-muted hover:border-primary/50 hover:text-foreground"
              )}
            >
              {on && (
                <span aria-hidden className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-white text-primary">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              )}
              <span className="text-sm font-bold">{DAY_NAMES[d]}</span>
              <span aria-hidden className="text-xs font-medium tabular-nums opacity-80">
                {hours}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

/** What the server refused, and the days it named ("days.5.slots.0.end" is the sixth day sent). */
const NO_CLASHES: TimingClash[] = [];

interface Failure {
  message: string;
  lines: string[];
  /** How many clashes there are that the list does not hold. */
  more: number;
  /** Teachers who would be in two places, listed with a way to fix each; empty for any other refusal. */
  clashes: TimingClash[];
  /** Filled periods that would be lost (SCHEDULE_IN_USE): one line a class, how many, and the classes; null for any other refusal. */
  lessons: LostPeriods | null;
}

/** The filled periods the server listed as lost (`LostPeriods.tsx`), only for this refusal. */
const lostLessons = (code: string | undefined, details: unknown): Failure["lessons"] => (code === "SCHEDULE_IN_USE" ? lostPeriodsOf(details) : null);

/**
 * What the page says when filled periods would be lost (2026-12-25, owner): in periods, never "lessons" (a lesson is a chapter here), and with
 * the way out that is on this page, not "take them out first".
 */
function lostMessage({ count, units }: NonNullable<Failure["lessons"]>): string {
  const who = units.length === 1 ? `${units[0]} has` : `${units.length} classes have`;
  return `${who} a subject in ${count} period${count === 1 ? "" : "s"} the school will no longer have. Take ${count === 1 ? "it" : "them"} out here, or keep more periods.`;
}

/**
 * "Take those periods out?" (2026-12-25, owner chose: the list and a button, as a class's own timing has): the filled periods the server listed are
 * taken out of the timetable and the timings saved, in one save. It cannot be undone, so it is asked.
 */
function TakeLessonsOutModal({ lessons, busy, onYes, onClose }: { lessons: NonNullable<Failure["lessons"]>; busy: boolean; onYes: () => void; onClose: () => void }) {
  const n = lessons.count;
  return (
    <AppModal
      title="Take those periods out?"
      icon={Trash2}
      tone="danger"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <HeroButton variant="danger" isPending={busy} onPress={onYes}>
            Take {n === 1 ? "this period" : `these ${n} periods`} out and save
          </HeroButton>
        </>
      }
    >
      <div role="alert" className="space-y-2 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-sm text-warning">
        <p className="font-semibold">
          {n === 1 ? "This period" : `These ${n} periods`} will be taken out of the timetable. This cannot be undone.
        </p>
        <ul className="list-disc space-y-0.5 pl-5">
          {lessons.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    </AppModal>
  );
}

/** The box that says why the server refused the save; Save takes you to it. */
const SAVE_FAILURE_ID = "timing-save-failure";

/** What the server refused, by day: "days.5.slots.0.end" is the sixth day sent. */
function refusedByDay(details: unknown, sent: { day: number }[]): string[] {
  return (Array.isArray(details) ? (details as { path?: string; message?: string }[]) : []).flatMap((d) => {
    const match = /^days\.(\d+)\./.exec(d.path ?? "");
    const day = match ? sent[Number(match[1])]?.day : undefined;
    return d.message ? [day ? `${DAY_NAMES[day]}: ${d.message}` : d.message] : [];
  });
}

/**
 * "Save the changes to the school's timing?": asked when another page is about to be opened with changes that were not saved. Save and
 * continue sends them and goes on only if they were saved (the reason is shown when they were not); Don't save goes on and the changes
 * are lost; Cancel stays.
 */
function SaveFirstModal({
  what,
  problem,
  save,
  onContinue,
  onStay,
}: {
  what: string;
  /** What is wrong with the numbers now (they cannot be saved until that is fixed), or null. */
  problem: string | null;
  save: () => Promise<string | null>;
  onContinue: () => void;
  onStay: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveAndGo() {
    // Not switched off for a wrong number (2026-12-24): the reason, which is under the words, shakes.
    if (problem) {
      showProblem("save-first-problem");
      return;
    }
    setBusy(true);
    setError(null);
    const why = await save();
    setBusy(false);
    if (why) setError(why);
    else onContinue();
  }

  return (
    <AppModal
      title={`Save the changes to ${what}?`}
      icon={Save}
      busy={busy}
      onClose={onStay}
      footer={
        <>
          <HeroButton variant="secondary" onPress={onStay} isDisabled={busy}>
            Cancel
          </HeroButton>
          <HeroButton variant="secondary" onPress={onContinue} isDisabled={busy}>
            Don't save
          </HeroButton>
          <HeroButton variant="primary" isPending={busy} onPress={() => void saveAndGo()}>
            Save and continue
          </HeroButton>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">You changed {what} and have not saved it.</p>
      {problem && (
        <p id="save-first-problem" tabIndex={-1} role="alert" className="text-sm font-medium text-danger outline-none">
          {problem}
        </p>
      )}
      <ModalError message={error} />
    </AppModal>
  );
}

/**
 * Everything on the page once the timings are read. The page holds what was changed in the school's week (the usual day and each day of the
 * week) and the one **Save changes**, fixed at the bottom of the screen, sends it (`PUT /timetable/school-day`). A department's own timing
 * and a class's own timing are changed in a window with a Save of its own (`DepartmentTimingDialog`, `ClassOwnTimingDialog`), so they are
 * saved when that Save is pressed. A department that has a timing of its own is sent again, with the rows it had, when the school's week is
 * saved with other usual days (its days are the school's usual days). Changes are kept against the timings they were made on: once those are
 * saved (the server's answer is put into the read) the changes are dropped and the boxes show what the server has.
 */
function Loaded({ schedules, departments, classes, onNext }: { schedules: Schedule[]; departments: DepartmentItem[]; classes: ClassItem[]; onNext: () => void }) {
  const { push } = useToast();
  const [saveWeek] = useSaveSchoolDayMutation();
  const read = useMemo(() => readWeek(schedules), [schedules]);
  const schoolSig = useMemo(() => JSON.stringify(schedules.filter((s) => s.scope === "all")), [schedules]);
  const [schoolEdit, setSchoolEdit] = useState<{ sig: string; plan: WeekPlan } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  // The filled periods about to be taken out, asked first ("Take those periods out?"); null when the window is closed.
  const [takingOut, setTakingOut] = useState<Failure["lessons"]>(null);
  const [clashesLeft, setClashesLeft] = useClashesLeft(failure?.clashes ?? NO_CLASHES);
  // When this visit last saved the week ("2:51 PM"), for the Saved line at the top; null until then.
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  // The department whose window is open (Change timing).
  const [windowOf, setWindowOf] = useState<string | null>(null);
  // Which tab is open (2026-11-23, the reference: Usual / Class / Department / Special day timings), kept in the address.
  const [params, setParams] = useSearchParams();
  const tab: TimingTab = TIMING_TABS.some((t) => t.id === params.get("tab")) ? (params.get("tab") as TimingTab) : "usual";
  const openTab = (next: TimingTab) =>
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      if (next === "usual") p.delete("tab");
      else p.set("tab", next);
      return p;
    });
  // A class's own timing in its window (null: closed; classId null: adding), and the class about to go back to the school's timing.
  const [classWindow, setClassWindow] = useState<{ classId: string | null } | null>(null);
  const [going, setGoing] = useState<{ id: string; name: string } | null>(null);
  // The days with a timing of their own (a PTM, a half day; 2026-11-22), and the one open in its window ("new" for Special day).
  const specialDays = useGetSpecialDaysQuery().data?.data.items ?? [];
  const [special, setSpecial] = useState<SpecialDay | "new" | null>(null);
  // The classes and departments ticked to move with the school's start (2026-11-22: none until ticked), kept against the timings they were ticked on.
  const [ticks, setTicks] = useState<{ sig: string; keys: string[] } | null>(null);
  // With the layout's footer strip the buttons have a place of their own; without it they are fixed over the page, which then leaves room for them.
  const hasFooter = useFooterSlot() !== null;

  // ---- The school's week ---------------------------------------------------------------------------------------------------------------
  const plan = schoolEdit && schoolEdit.sig === schoolSig ? schoolEdit.plan : read.plan;
  const schoolEdited = plan !== read.plan && JSON.stringify(plan) !== JSON.stringify(read.plan);
  // A school with no timing yet starts at the usual numbers, and those can be saved as they are.
  const dirty = read.isNew || (schoolEdited && JSON.stringify(weekBody(plan)) !== JSON.stringify(weekBody(read.plan)));
  const problems = weekProblems(plan);
  const problemOf = (where: "usual" | "week" | number) => problems.find((p) => p.where === where)?.message;

  // ---- Classes and departments that follow the school --------------------------------------------------------------------------------------
  // Each class or department with hours of its own has a tick (2026-11-22; none until ticked). Since 2026-12-19 (owner: "tick ko aisa bana do") a
  // ticked one is put on the school's times (`followSchool`), not only moved by the minutes the start moved: it is offered whenever the school's
  // week was changed, and its new rows go in the same save (`retimed`), so the clash check sees both together.
  const others = schedules.filter((s) => s.scope !== "all" && periodCount(s.slots) > 0);
  const classNameOf = (id: string) => classes.find((c) => c.id === id)?.name;
  const movable = movableGroups(others, (s) => (s.departmentId ? departments.find((d) => d.id === s.departmentId)?.name : s.classIds.length === 1 ? classNameOf(s.classIds[0]) : undefined) ?? s.name);
  const ticked = new Set(ticks && ticks.sig === schoolSig ? ticks.keys : []);
  const toggleTick = (key: string) => {
    setTicks({ sig: schoolSig, keys: ticked.has(key) ? [...ticked].filter((k) => k !== key) : [...ticked, key] });
    // What the last save was refused for was about the other choice.
    setFailure(null);
  };
  const firstProblem = problems[0]?.message ?? null;
  // Save stays on while something is wrong (2026-12-23, owner: "save enable rahe, error ke paas scroll karke le jao"): pressing it takes you to the
  // first error (opening the Usual tab first when another tab is open) instead of sending. `jump` is a new object each press, so it runs each time.
  const [jump, setJump] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (!jump) return;
    // The Usual tab may not be drawn yet (it was opened by the same press): wait for it, then go.
    if (!document.getElementById(jump.id) && tab !== "usual") return;
    showProblem(jump.id);
    setJump(null);
  }, [jump, tab]);
  const goToProblem = () => {
    const first = problems[0];
    if (!first) return;
    if (tab !== "usual") openTab("usual");
    setJump({ id: `timing-problem-${first.where}` });
  };
  // The server refused what was sent (`why` is its reason): the same, to the box that says it.
  const goToFailure = (why: string | null) => {
    if (!why) return;
    if (tab !== "usual") openTab("usual");
    setJump({ id: SAVE_FAILURE_ID });
  };

  // ---- The departments --------------------------------------------------------------------------------------------------------------------
  // The school's length of a period: a department set by hours (Pre-Primary) gets periods of it.
  const periodMinutes = plan.usual.periodMinutes;
  const rows: DepartmentRow[] = departments.map((department) => {
    const have = storedSetup(department, schedules, plan.usual);
    return { department, own: have.stored, summary: deptSummary(have.setup, periodMinutes), slots: deptRows(have.setup, periodMinutes) };
  });
  // The classes the school's own timing is for: not a class with a timing of its own, nor one of a department that has one.
  const ownClasses = new Set(classOwnTimings(schedules).map((o) => o.classId));
  const ownDepartments = new Set(rows.filter((r) => r.own).map((r) => r.department.id));
  const followers = classes.filter((c) => !ownClasses.has(c.id) && !(c.departmentId && ownDepartments.has(c.departmentId))).length;
  // A department's or a class's own timing covers the school's usual days (a holiday of its own stays): when the school's week is saved with other usual days,
  // it is given them (a class too since 2026-12-29: a Saturday made a holiday was refused because of it, and a new school day ran at the school's hours) in the same save (2026-12-19: one request, so a refusal leaves nothing half saved).
  const usual = usualDays(plan);
  const holidaysOf = (own: Schedule) =>
    schedules.filter((s) => s.scope === "only" && periodCount(s.slots) === 0 && s.departmentId === own.departmentId && (own.departmentId || s.classIds.join() === own.classIds.join())).flatMap((s) => s.days);
  /** The days a group is to be given; none when its days are those already (or it is an old timing made for several classes). */
  const newDaysOf = (g: MovableGroup): number[] => {
    const own = g.timings[0];
    if ((!own.departmentId && (own.scope !== "only" || own.classIds.length !== 1)) || !schoolEdited || !dirty) return [];
    const off = holidaysOf(own);
    const want = usual.filter((day) => !off.includes(day));
    const have = [...new Set(g.timings.flatMap((s) => s.days))].sort((a, b) => a - b);
    return JSON.stringify(have) === JSON.stringify(want) ? [] : want;
  };
  const followedOf = (g: MovableGroup) => followSchool(g.timings, plan, newDaysOf(g));
  // Only those a tick would change are offered (2026-12-19: "3:50 PM → 3:50 PM" was offered for a class the change did not touch).
  const rowsKey = (rows: readonly Slot[]) => rows.map((r) => `${r.kind}|${r.label}|${r.start}|${r.end}`).join();
  const changedByTick = (g: MovableGroup) => {
    const now = new Map(g.timings.flatMap((t) => t.days.map((day) => [day, rowsKey(t.slots)] as const)));
    const next = followedOf(g);
    return next.length !== now.size || next.some((d) => now.get(d.day) !== rowsKey(d.slots));
  };
  const offered = read.isNew || !dirty ? [] : movable.filter(changedByTick);
  // A group's days are said on its main timing; its other timings are sent with none, so the server makes them again where days differ.
  const retimed = movable.flatMap((g) => {
    const follows = ticked.has(g.key) && offered.some((o) => o.key === g.key);
    const moved = newDaysOf(g);
    if (!follows && moved.length === 0) return [];
    const main = mainTiming(g.timings);
    const days = follows ? followedOf(g) : moved.map((day) => ({ day, slots: main.slots }));
    return g.timings.map((s) => ({ id: s.id, days: s === main ? days : [] }));
  });

  // The school's lunch as this change makes it, when it moves (2026-12-25, owner: one lunch for the school; each own timing says whether its lunch
  // moves, and the teacher clash an unticked one makes is said beside its tick).
  const lunchMoved =
    plan.usual.lunchStart && plan.usual.lunchEnd && (plan.usual.lunchStart !== read.plan.usual.lunchStart || plan.usual.lunchEnd !== read.plan.usual.lunchEnd)
      ? { start: plan.usual.lunchStart, end: plan.usual.lunchEnd }
      : null;
  const classesOfGroup = (g: MovableGroup) => new Set(g.timings.flatMap((s) => (s.departmentId ? classes.filter((c) => c.departmentId === s.departmentId).map((c) => c.id) : s.classIds)));
  const clashOf = (g: MovableGroup): string | null => {
    if (!failure || ticked.has(g.key)) return null;
    const mine = classesOfGroup(g);
    const clash = failure.clashes.find((c) => c.lessons.some((l) => l.classId && mine.has(l.classId)));
    if (!clash) return null;
    const from = clash.lessons.reduce((late, l) => (l.start > late ? l.start : late), clash.lessons[0].start);
    const to = clash.lessons.reduce((early, l) => (l.end < early ? l.end : early), clash.lessons[0].end);
    return `${clash.who} would be in ${clash.lessons.map((l) => l.label).join(" and ")} together on ${DAY_NAMES[clash.day]}, ${clock12(from)}–${clock12(to)}. Tick ${g.name} to change it too, or give one of them another teacher below.`;
  };

  // ---- Changing --------------------------------------------------------------------------------------------------------------------------
  const editPlan = (next: WeekPlan) => {
    setSchoolEdit({ sig: schoolSig, plan: next });
    setFailure(null);
  };
  // The usual day was edited: when its start moved, the lunch and the days of its own move with it (`moveStart`). A start box that was cleared
  // and typed again is measured from the last whole start, kept here.
  const lastStart = useRef(plan.usual.start);
  const editUsual = (usual: DaySetup) => {
    if (clockToMinutes(plan.usual.start) !== null) lastStart.current = plan.usual.start;
    editPlan(moveStart(plan, usual, lastStart.current));
  };
  const setMode = (day: number, mode: DayMode) => editPlan({ ...plan, days: { ...plan.days, [day]: { mode } } });
  const throwAway = () => {
    setSchoolEdit(null);
    setTicks(null);
    setFailure(null);
  };

  /** Sends the school's week, and then the departments whose days moved with it. Answers why it could not be saved (in words), or null when it was. */
  async function saveAll(removeLessons = false): Promise<string | null> {
    if (firstProblem) return firstProblem;
    setFailure(null);
    if (!dirty) return null;
    // The school's week carries what changes for the classes and departments, so the server saves and checks them together.
    const sent: SchoolDayInput = { ...weekBody(plan), ...(retimed.length > 0 ? { retimed } : {}), ...(removeLessons ? { removeLessons } : {}) };
    setSaving(true);
    try {
      await saveWeek(sent).unwrap();
    } catch (err) {
      const e = getApiError(err);
      const message = e?.message ?? "Could not save the timings. Please try again.";
      const clashes = timingClashes(e);
      // A day's own lines only for a form check: a refusal such as OUTSIDE_SCHOOL_TIME says it all in its message, and its detail only marks the
      // field ("Inside the school's hours" read as a second line, 2026-12-25).
      const lines = clashes.length > 0 || e?.code !== "VALIDATION_ERROR" ? [] : refusedByDay(e?.details, sent.days);
      setFailure({ message, lines, clashes, more: timingClashTotal(e) - clashes.length, lessons: clashes.length > 0 ? null : lostLessons(e?.code, e?.details) });
      return [message, ...lines].join(" ");
    } finally {
      setSaving(false);
    }
    push("success", retimed.length > 0 ? "Timings saved" : "School timings saved");
    setSavedAt(nowIn12());
    return null;
  }

  // Changes that were not saved are asked about before another page or a reload takes them away.
  // Opening another tab of this page (only `tab` changes, 2026-11-23) keeps the changes on screen: nothing is asked then.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => schoolEdited && (currentLocation.pathname !== nextLocation.pathname || withoutTab(currentLocation.search) !== withoutTab(nextLocation.search)));
  useEffect(() => {
    if (!schoolEdited) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [schoolEdited]);

  const windowDepartment = windowOf ? departments.find((d) => d.id === windowOf) : undefined;
  // The rows of the usual day: its figures (School time, Class time, Periods, Lunch) and its bar are worked out from them.
  const usualSlots = generateDay(plan.usual).slots;
  // The week as it will be once saved, to say when the school ends: with its last class (2026-12-29, owner).
  const retimedDays = new Map(retimed.map((r) => [r.id, r.days]));
  const willBe: Schedule[] = [
    ...(usual.length > 0 ? [{ id: "usual", name: "", scope: "all" as const, classIds: [], departmentId: null, days: usual, slots: usualSlots, periods: periodCount(usualSlots) }] : []),
    ...schedules
      .filter((s) => s.scope !== "all")
      .flatMap((s) => retimedDays.get(s.id)?.map((d) => ({ ...s, days: [d.day], slots: d.slots })) ?? [s]),
  ];
  const classIds = classes.map((c) => c.id);
  const ends = new Map(usual.flatMap((day) => {
    const end = schoolEnd(willBe, classIds, day);
    return end ? [[day, end] as const] : [];
  }));
  const latest = [...ends.values()].sort((a, b) => b.end.localeCompare(a.end))[0];
  const till = latest && latest.last.length > 0 ? { end: latest.end, who: latest.last.length === 1 ? `${classNameOf(latest.last[0]) ?? "1 class"} ends last` : `${latest.last.length} classes end last` } : undefined;

  return (
    <div className={cn("space-y-5", !hasFooter && "pb-24")}>
      <Header status={<SavedPill dirty={dirty} savedAt={savedAt} />} />
      {/* The reference picture (2026-11-23): the tabs and what the open one holds, the whole width (Quick actions and Other timings beside them were
          taken away the same day: "full width rakho"). */}
      <div className="min-w-0 space-y-5">
        <div className="min-w-0 space-y-5">
          <PageTabs label="Which timings" tabs={TIMING_TABS} value={tab} onChange={openTab} />

          <TabPanel tab={tab} className="space-y-5">
          {tab === "usual" && (
          <>
          <Card className="space-y-5 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                  <Clock3 className="size-6" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-section-heading">Usual school day</h2>
                  <p className="text-sm text-foreground-muted">Applies to all classes without their own timing</p>
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => setPreviewing(true)}>
                <Send className="size-4" aria-hidden />
                Preview week
              </Button>
            </div>

            <DayFigures slots={usualSlots} till={till} />
            {/* No "Your day at a glance" bar here (2026-12-26, owner): the periods and breaks below show the same, in its colours. */}

            <div className="border-t border-border pt-5">
              <DayFields adaptive idPrefix="usual" name="Usual day" value={plan.usual} onChange={editUsual} />
            </div>
            {problemOf("usual") && (
              <p id="timing-problem-usual" tabIndex={-1} role="alert" className="scroll-mt-24 text-sm font-medium text-danger outline-none">
                {problemOf("usual")}
              </p>
            )}
            {/* Only when the school's week changed and some class or department keeps hours of its own: a tick for each, to move it too when this is saved. */}
            {offered.length > 0 && <FollowSchoolBox groups={offered} plan={plan} followedOf={followedOf} ticked={ticked} onToggle={toggleTick} lunch={lunchMoved} clashOf={clashOf} />}
          </Card>

          <WeekDays plan={plan} endOf={(day) => ends.get(day)?.end ?? null} setMode={setMode} />

          {read.handMade.length > 0 && (
            <p className="flex items-start gap-2 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-sm text-warning">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>Some times of {read.handMade.join(", ")} were changed by hand. Saving here makes the periods again from these numbers.</span>
            </p>
          )}
          {problemOf("week") && (
            <p id="timing-problem-week" tabIndex={-1} role="alert" className="scroll-mt-24 text-sm font-medium text-danger outline-none">
              {problemOf("week")}
            </p>
          )}
          {/* Why the server refused the save: Save brings it to the middle of the screen and shakes it (2026-12-25, owner: it sat below the fold). */}
          {failure && (
            <div id={SAVE_FAILURE_ID} tabIndex={-1} className="scroll-mt-24 outline-none">
              {failure.clashes.length > 0 && <TimingClashList left={clashesLeft} more={failure.more} onLeft={setClashesLeft} saveLabel="Save changes" cancelLabel="Discard" />}
              {failure.clashes.length === 0 && (
                <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
                  <p className="font-medium">{failure.lessons ? lostMessage(failure.lessons) : failure.message}</p>
                  {failure.lines.map((line) => (
                    <p key={line} className="mt-1">
                      {line}
                    </p>
                  ))}
                  {/* Every filled period that would be lost, and a way out here (2026-12-25): taken out after "Are you sure?", in the same save. */}
                  {failure.lessons && (
                    <>
                      <ul aria-label="Periods that would be lost" className="mt-2 list-disc space-y-0.5 pl-5">
                        {failure.lessons.lines.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                      <div className="mt-3">
                        <Button variant="outline" size="sm" onClick={() => setTakingOut(failure.lessons)}>
                          <Trash2 className="size-4" aria-hidden />
                          Take {failure.lessons.count === 1 ? "this period" : `these ${failure.lessons.count} periods`} out and save
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          {!dirty && (
            <button type="button" onClick={onNext} className={quietButtonClass}>
              Now make each class's timetable
              <ArrowRight className="size-4" aria-hidden />
            </button>
          )}
          </>
          )}

          {tab === "class" && (
            <ClassTimingsCard
              classes={classes}
              departments={departments}
              schedules={schedules}
              onAdd={() => setClassWindow({ classId: null })}
              onEdit={(classId) => setClassWindow({ classId })}
              onUseSchool={setGoing}
            />
          )}
          {tab === "department" && <DepartmentTimingsCard rows={rows} onChangeDepartment={setWindowOf} />}
          {tab === "teacher" && <TeacherTimingsCard classes={classes} />}
          {tab === "special" && <SpecialDaysCard days={specialDays} onChange={setSpecial} onAdd={() => setSpecial("new")} />}
          </TabPanel>
        </div>
      </div>

      {special && <SpecialDayDialog day={special === "new" ? null : special} usual={plan.usual} classes={classes} onClose={() => setSpecial(null)} />}
      {classWindow && (
        <ClassOwnTimingDialog
          key={classWindow.classId ?? "new"}
          classes={classes}
          schedules={schedules}
          classId={classWindow.classId}
          onClose={() => setClassWindow(null)}
          // The button of the window does not act at once: the window closes and "Are you sure?" opens.
          onUseSchool={(klass) => {
            setClassWindow(null);
            setGoing(klass);
          }}
        />
      )}
      {going && <UseSchoolTimingModal key={going.id} klass={going} onClose={() => setGoing(null)} />}

      {/* Fixed to the bottom of the screen (it does not move when the page scrolls): what is waiting to be saved at the left, Discard and Save
          changes at the right. With nothing to save, Save changes stays (off) and the top says Saved. */}
      <FixedSaveBar
        note={
          dirty ? (
            <p className="flex items-start gap-2.5">
              <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-orange ring-4 ring-orange/20" />
              <span className="min-w-0">
                <span className="block text-sm font-bold text-foreground">You have unsaved changes</span>
                <span className="block truncate text-xs text-foreground-muted">
                  {whatChanged(read.plan, plan, read.isNew)} · applies to {followers} {followers === 1 ? "class" : "classes"}
                </span>
              </span>
            </p>
          ) : undefined
        }
      >
        {schoolEdited && (
          <Button variant="outline" onClick={throwAway}>
            Discard
          </Button>
        )}
        <Button variant="accent" onClick={() => (firstProblem ? goToProblem() : void saveAll().then(goToFailure))} loading={saving} disabled={!dirty} className="disabled:bg-orange-soft disabled:text-orange-hover/60 disabled:opacity-100 disabled:shadow-none">
          {!saving && <Check className="size-4" aria-hidden />}
          Save changes
        </Button>
      </FixedSaveBar>

      {takingOut && (
        <TakeLessonsOutModal
          lessons={takingOut}
          busy={saving}
          onClose={() => setTakingOut(null)}
          onYes={() =>
            void saveAll(true).then((why) => {
              setTakingOut(null);
              goToFailure(why);
            })
          }
        />
      )}
      {previewing && <PreviewWeekModal plan={plan} onClose={() => setPreviewing(false)} />}
      {windowDepartment && <DepartmentTimingDialog key={windowDepartment.id} department={windowDepartment} classes={classes} schedules={schedules} plan={read.plan} onClose={() => setWindowOf(null)} />}
      {blocker.state === "blocked" && <SaveFirstModal what="the school's timing" problem={firstProblem} save={saveAll} onContinue={() => blocker.proceed()} onStay={() => blocker.reset()} />}
    </div>
  );
}

/**
 * School timings (`/school/timings`, 2026-11-13 redesign after the reference pictures): on the left the school's usual day (the numbers, the day
 * drawn as a timeline) and what each day of the week does; beside it, the timings that differ: each department can follow the school or keep
 * a timing of its own, and any one class can come at hours of its own. A class follows its own timing, else its department's, else the
 * school's. The boxes are the same everywhere (starts, each period, how many, assembly, lunch, a short break). Save changes, fixed at the bottom
 * of the screen, saves the school's week; a department and a class each have a window with a Save of its own. Asked about before changes that
 * are not saved are lost.
 * The column beside the day (Class timings, then Department timings) starts level with the Usual school day card, under the title, and its
 * last card grows so that both columns end together (2026-11-13).
 */
export function SchoolTimings({ onNext }: { onNext: () => void }) {
  const res = useGetSchedulesQuery();
  const structure = useGetStructureQuery().data?.data;
  const schedules = res.data?.data.items;

  if (res.error && !schedules) {
    return (
      <div className="space-y-5">
        <Header />
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the timings."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      </div>
    );
  }
  if (!schedules) {
    return (
      <div className="space-y-5" aria-busy="true">
        <Header />
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }
  return <Loaded schedules={schedules} departments={structure?.departments ?? []} classes={structure?.classes ?? []} onNext={onNext} />;
}

/** A class or department with hours of its own, with all its timings (a department can have a short Saturday too): what one tick moves. */
interface MovableGroup {
  key: string;
  name: string;
  timings: Schedule[];
}

/** The timings of the classes and departments, one group for each (by department, else by the one class, else the timing itself), in the order listed. */
function movableGroups(timings: readonly Schedule[], nameOf: (s: Schedule) => string): MovableGroup[] {
  const groups = new Map<string, MovableGroup>();
  for (const s of timings) {
    const key = s.departmentId ? `d:${s.departmentId}` : s.classIds.length === 1 ? `c:${s.classIds[0]}` : `s:${s.id}`;
    const group = groups.get(key) ?? { key, name: nameOf(s), timings: [] };
    group.timings.push(s);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/**
 * The school's week was changed and some classes or departments keep hours of their own: a tick for each (2026-11-22). A ticked one is put on the
 * school's times when this is saved, with its own number of periods but no more than the school has (2026-12-25); an unticked one keeps
 * its hours. None is ticked to begin with.
 */
function FollowSchoolBox({
  groups,
  plan,
  followedOf,
  ticked,
  onToggle,
  lunch,
  clashOf,
}: {
  groups: MovableGroup[];
  plan: WeekPlan;
  followedOf: (g: MovableGroup) => { day: number; slots: Slot[] }[];
  ticked: Set<string>;
  onToggle: (key: string) => void;
  /** The school's new lunch when this change moves it (2026-12-25, owner: one lunch for the school; say what each own timing's lunch does). */
  lunch: { start: string; end: string } | null;
  /** The teacher clash the save was refused for because this one keeps its own hours, in words; null for none. */
  clashOf: (g: MovableGroup) => string | null;
}) {
  const span = (rows: readonly Slot[]) => (rows.length > 0 ? `${clock12(rows[0].start)}–${clock12(rows[rows.length - 1].end)}` : "–");
  const lunchOf = (rows: readonly Slot[]) => rows.find((s) => s.kind === "lunch");
  return (
    <div className="rounded-xl border border-primary/20 bg-primary-soft px-4 py-3 text-sm text-primary-deep">
      <p className="flex items-center gap-2 font-semibold">
        <Info className="size-4 shrink-0" aria-hidden />
        Put these on the school&apos;s times too?
      </p>
      {lunch && (
        <p className="mt-1 pl-6 text-xs font-medium text-primary-deep">
          The school&apos;s lunch changes to {clock12(lunch.start)}–{clock12(lunch.end)}.
        </p>
      )}
      <ul aria-label="Follow the school's times" className="mt-2 space-y-1.5">
        {groups.map((g) => {
          // The hours of its main timing, what its usual day would become, and the days that would differ from that.
          const main = mainTiming(g.timings);
          const next = followedOf(g);
          const usual = next.find((d) => plan.days[d.day].mode === "usual") ?? next[0];
          const closed = [...new Set(g.timings.flatMap((s) => s.days))].filter((day) => !next.some((d) => d.day === day)).sort((a, b) => a - b);
          const others = usual
            ? [...next.filter((d) => span(d.slots) !== span(usual.slots)).map((d) => `${DAY_SHORT[d.day]} ${span(d.slots)}`), ...closed.map((day) => `${DAY_SHORT[day]} closed`)]
            : [];
          const count = periodCount(main.slots);
          const on = ticked.has(g.key);
          // Its own lunch, and what becomes of it: it stays unless ticked.
          const own = lunchOf(main.slots);
          const moved = usual ? lunchOf(usual.slots) : undefined;
          const lunchWords = !lunch
            ? null
            : on
              ? moved
                ? `Its lunch moves to ${clock12(moved.start)}–${clock12(moved.end)}.`
                : null
              : own
                ? `Its lunch stays ${clock12(own.start)}–${clock12(own.end)}.`
                : "It has no lunch.";
          const clash = clashOf(g);
          return (
            <li key={g.key} className="space-y-0.5">
              <label className="flex cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-1">
                <input type="checkbox" aria-label={`Change ${g.name} too`} className="size-4 accent-[var(--color-primary)]" checked={on} onChange={() => onToggle(g.key)} />
                <span className="font-semibold text-foreground">{g.name}</span>
                <span className="text-foreground-muted">
                  {count} period{count === 1 ? "" : "s"}
                </span>
                <span className="tabular-nums text-foreground-muted">
                  {span(main.slots)}
                  {/* What it would become, always said: bold when ticked. */}
                  {usual && (
                    <span className={cn(on ? "font-semibold text-primary-deep" : "text-foreground-muted")}>
                      {" "}
                      → {[span(usual.slots), ...others].join(" · ")}
                    </span>
                  )}
                </span>
              </label>
              {lunchWords && <p className="pl-6.5 text-xs text-foreground-muted">{lunchWords}</p>}
              {clash && (
                <p role="alert" className="pl-6.5 text-xs font-semibold text-danger">
                  {clash}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** An address's search part without the open tab: a change of tab alone is not leaving the page. */
const withoutTab = (search: string) => {
  const p = new URLSearchParams(search);
  p.delete("tab");
  return p.toString();
};

/** The tabs of the page (2026-11-23, the reference picture). */
type TimingTab = "usual" | "class" | "department" | "teacher" | "special";
const TIMING_TABS: { id: TimingTab; label: string; icon: typeof Clock3 }[] = [
  { id: "usual", label: "Usual Timings", icon: Clock3 },
  { id: "class", label: "Class Timings", icon: UsersRound },
  { id: "department", label: "Department Timings", icon: Landmark },
  // 2026-12-04: when each department's teachers come and leave (read only when the tab is opened).
  { id: "teacher", label: "Teacher Timings", icon: Presentation },
  { id: "special", label: "Special Day Timings", icon: Star },
];
