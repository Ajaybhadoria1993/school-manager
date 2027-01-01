import { useMemo, useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { CircleAlert, School } from "lucide-react";
import { DAY_NAMES, SUBJECT_PRESETS } from "../../constants/timetable";
import { useGetGridQuery, useGetOverviewQuery, useGetSubjectsQuery, usePlaceTeacherPeriodsMutation, useQuickAddSubjectsMutation } from "../../redux/api/timetableApi";
import { useOneDays } from "../../hooks/useOneDays";
import type { GridView, Teacher } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { clock12 } from "../../utils/clock";
import { cn } from "../../utils/helpers";
import { ALL_WEEKS, answeredEntry, byKey, daysText, entryOf, alwaysNoteOf, everyWeek, gridRefOf, rowProblems, unitOf, unitValue, weeksText, whenText, withHandoff, type PeriodRow } from "../../utils/teacherPeriods";
import { openingDate, PRESET_PREFIX, subjectChoices, type Spread, type SubjectChoice } from "../../utils/timetable";
import { dayAndMonth, oneDayDate, periodDates } from "../../utils/teacherChange";
import { todayInIndia } from "../../utils/students";
import { TeacherChangeDialog, type TeacherScope } from "../timetable/TeacherChangeDialog";
import { PeriodPicker } from "../timetable/PeriodPicker";
import { CancelButton } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The days a choice of how far reaches in the class: the day clicked, its half of the week (the first days or the last), or every school day. */
function reachOf(grid: GridView, day: number, spread: Spread): number[] {
  const days = grid.days.map((d) => d.day).sort((a, b) => a - b);
  if (spread === "period") return [day];
  if (spread === "week") return days;
  const at = days.indexOf(day);
  if (at < 0) return [day];
  const first = Math.ceil(days.length / 2);
  return at < first ? days.slice(0, first) : days.slice(first);
}

/**
 * A box of a teacher's timetable clicked (2026-12-26, the owner: "aisa hi open karo, bas yahan class select karne ka option do, baaki class timetable
 * jaisa hi modal rahe; teacher select karne ka option nahi dena, kyunki usi ke andar jaakar uska timetable set kar raha hun"): the class timetable's
 * period window, for this teacher. The class first, then how far (this period, half the week, the whole week), the weeks of the month, and the
 * subject from the class's list (the ones they teach first) or the school's. What would be in the way is said with the same ticks as the Assign
 * class window; **Save** puts it in the timetable.
 */
export function TeacherPeriodWindow({ teacher, day, period, start, end, week, onClose }: { teacher: Teacher; day: number; period: number; start: string; end: string; week: number; onClose: () => void }) {
  const [unit, setUnit] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [spread, setSpread] = useState<Spread>("week");
  // Every week of the month (2026-12-26, the owner: the weeks are not split any more).
  const weeks = ALL_WEEKS as readonly number[] as number[];
  const [replace, setReplace] = useState(false);
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const { push } = useToast();
  const [place, { isLoading: saving }] = usePlaceTeacherPeriodsMutation();
  const [quickAdd] = useQuickAddSubjectsMutation();
  const { save: saveDays, takeBack, saving: savingDay } = useOneDays();
  // The period has this subject with another teacher (2026-12-26, the owner: "wahan bhi aana chahiye ki aaj ke liye, only Monday ya only is date ko"):
  // the class timetable's How long question, asked at Save.
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  const units = (useGetOverviewQuery({ status: "all" }).data?.data.units ?? []).filter((u) => u.hasTiming);
  const school = useGetSubjectsQuery("active").data?.data.items;
  // Week 1 always (the class's subjects and periods); the other weeks when they are ticked.
  const g1 = useGetGridQuery(unit ? gridRefOf(unit, 1) : skipToken);
  const g2 = useGetGridQuery(unit && weeks.includes(2) ? gridRefOf(unit, 2) : skipToken).data?.data;
  const g3 = useGetGridQuery(unit && weeks.includes(3) ? gridRefOf(unit, 3) : skipToken).data?.data;
  const g4 = useGetGridQuery(unit && weeks.includes(4) ? gridRefOf(unit, 4) : skipToken).data?.data;
  const grid = g1.data?.data;
  const grids = new Map<number, GridView>([...(grid ? [[1, grid] as const] : []), ...(g2 ? [[2, g2] as const] : []), ...(g3 ? [[3, g3] as const] : []), ...(g4 ? [[4, g4] as const] : [])]);

  const base: PeriodRow = { key: "box", unit, subjectId, period, days: grid ? reachOf(grid, day, spread) : [day], weeks, replace, take: false };
  // The period has this subject with another teacher: only these periods until How long is answered.
  const { handoff, asks, otherTaken, row, facts } = withHandoff(base, grids, teacher.id);
  const subjectLabel = grid?.allotments.find((a) => a.subjectId === subjectId)?.subjectName;
  const problems = [...rowProblems(row, facts, teacher.name, subjectLabel)];
  const all = everyWeek(weeks);

  // The class's subjects (the ones the teacher teaches first), then the school's others, then the usual ones.
  const choices = useMemo(() => {
    if (!grid) return [] as SubjectChoice[];
    const list = subjectChoices({ allotments: grid.allotments, school: school ?? [], presets: SUBJECT_PRESETS, placed: new Map(Object.entries(grid.stats.placed)) });
    const mine = (c: SubjectChoice) => c.teacherId === teacher.id || teacher.subjectIds.includes(c.value);
    return [...list.filter(mine), ...list.filter((c) => !mine(c))];
  }, [grid, school, teacher.id, teacher.subjectIds]);
  const subjectName = choices.find((c) => c.value === subjectId)?.label ?? "This subject";
  const slot = grid?.days.find((d) => d.day === day)?.slots.find((s) => s.period === period);

  const pick = (id: string) => {
    setSubjectId(id);
    setReplace(false);
    setFailure(null);
  };
  async function addByName(name: string) {
    const known = school?.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (known) return pick(known.id);
    try {
      const made = (await quickAdd([name]).unwrap()).data.created[0];
      if (made) {
        pick(made.id);
        push("success", `${made.name} is added to your school's subjects`);
      } else setFailure(`${name} could not be added. Please try again.`);
    } catch (err) {
      setFailure(getApiError(err)?.message ?? `${name} could not be added. Please try again.`);
    }
  }
  async function choose(choice: SubjectChoice) {
    if (choice.value.startsWith(PRESET_PREFIX)) return addByName(choice.label);
    pick(choice.value);
  }

  async function save() {
    setTried(true);
    setFailure(null);
    if (problems.length > 0 || !facts) {
      setShake((n) => n + 1);
      return;
    }
    if (asks) {
      setAskError(null);
      setAsking(true);
      return;
    }
    await keep(entryOf(row, facts));
  }

  /** The answer to How long: every period of the subject (it becomes theirs), or only the dates chosen (one-day changes; the box's other days go in the week). */
  async function answer(scope: TeacherScope, chosen: string[]) {
    if (!facts) return;
    setAskError(null);
    if (scope === "always") return keep(answeredEntry(row, facts, "always"));
    try {
      await saveDays({ ...unitOf(unit), dates: chosen, period, subjectId, teacherId: teacher.id });
    } catch (err) {
      setAskError(getApiError(err)?.message ?? "Could not save. Try again.");
      return;
    }
    const rest = row.days.filter((d) => !handed.includes(d));
    if (rest.length === 0) {
      push("success", `${teacher.name} teaches ${subjectName} on ${chosen.map(dayAndMonth).join(", ")}, period ${period}`);
      return onClose();
    }
    const entry = entryOf({ ...row, days: rest }, facts);
    // All or nothing: the dates are taken back if the box's other days cannot be saved.
    if (!(await keep({ ...entry, ...(entry.replace ? { replace: entry.replace.filter((x) => rest.includes(x.day)) } : {}) }))) await takeBack();
  }

  /** Saved in the week; false when that failed (said in the window). */
  async function keep(entry: ReturnType<typeof entryOf>): Promise<boolean> {
    try {
      const res = await place({ id: teacher.id, entries: [entry] }).unwrap();
      const total = res.data.saved.reduce((sum, s) => sum + s.periods, 0);
      push("success", `${plural(total, "period")} put in the timetable for ${teacher.name}`);
      onClose();
      return true;
    } catch (err) {
      const e = getApiError(err);
      const said = Array.isArray(e?.details) ? (e.details as { message: string }[]).map((d) => d.message) : [];
      const message = said.length > 0 ? said.join(". ") : (e?.message ?? "Could not save. Try again.");
      if (asking) setAskError(message);
      else {
        setFailure(message);
        setShake((n) => n + 1);
      }
      return false;
    }
  }

  // The days the period has this subject with another teacher, and the dates of each to come, Week 1 to Week 4 (2027-01-01), in a published timetable.
  const handed = [...new Set(handoff.map((h) => h.day))].sort((a, b) => a - b);
  const today = todayInIndia();
  const dates = grid?.status === "published" ? handed.flatMap((d) => periodDates(week, openingDate(week, today), d, today)).sort() : [];
  const mainId = grid?.allotments.find((a) => a.subjectId === subjectId)?.teacherId ?? null;
  const nameOfTeacher = (id: string | null) => (id ? (grid?.teachers.find((t) => t.id === id)?.name ?? null) : null);

  const shown = tried ? problems : problems.filter((p) => !p.startsWith("Choose the"));

  if (asking) {
    return (
      <TeacherChangeDialog
        teacherName={teacher.name}
        subjectName={subjectName}
        mainName={nameOfTeacher(mainId)}
        isMain={mainId === teacher.id}
        classId={unitOf(unit).classId}
        classLabel={units.find((u) => unitValue(u.classId, u.sectionId) === unit)?.label ?? "this class"}
        periodText={`${daysText(row.days)}, Period ${period}`}
        dates={dates}
        startOn={oneDayDate(week, openingDate(week, today), handed.includes(day) ? day : (handed[0] ?? day), today)}
        given={(grid?.oneDay ?? []).filter((o) => o.period === period).map((o) => ({ date: o.date, teacherName: o.teacher.name, mine: o.teacher.id === teacher.id }))}
        busy={saving || savingDay}
        error={askError}
        alwaysNote={alwaysNoteOf(row, grids, teacher.id, teacher.name, subjectName)}
        onChoose={(scope, _free, chosen) => void answer(scope, chosen)}
        onClose={() => setAsking(false)}
      />
    );
  }

  return (
    <PeriodPicker
      title={`${DAY_NAMES[day]}, Period ${period}`}
      times={`${clock12(slot?.start ?? start)} to ${clock12(slot?.end ?? end)}`}
      choices={choices}
      current={subjectId ? [subjectId] : []}
      teacherName={(id) => (id ? (grid?.teachers.find((t) => t.id === id)?.name ?? null) : null)}
      trouble={() => null}
      onChoose={choose}
      onCreate={(name) => (unit ? addByName(name) : setFailure("Choose the class first"))}
      spread={{ value: spread, onChange: setSpread }}
      onClose={onClose}
      emptyText={!unit ? "Choose the class first" : !grid ? "Loading the class…" : undefined}
      top={
        // The first thing to choose (2026-12-26, the owner: "proper height, highlight"): as high as the search box, marked until chosen.
        <div>
        <p className="pb-1 text-[11px] font-bold uppercase tracking-wide text-foreground-muted">Class</p>
        <Select
          aria-label="Class"
          icon={School}
          triggerClassName={cn("h-11! text-sm", unit ? "border-primary/40! bg-primary-soft/60! font-bold text-primary-deep" : "border-primary! ring-4 ring-primary/15")}
          placeholder="Choose the class"
          options={units.map((u) => ({ value: unitValue(u.classId, u.sectionId), label: u.label }))}
          value={unit}
          onChange={(next) => {
            setUnit(next);
            pick("");
          }}
        />
        </div>
      }
      bottom={
        <div className="space-y-2.5">
          {facts && subjectId && facts.adds > 0 && (
            <p className="text-sm font-semibold text-foreground">
              {teacher.name} · {subjectName} · {daysText(row.days)}
              {!all && weeks.length > 0 && ` · ${weeksText(weeks)}`}
            </p>
          )}
          {facts && facts.becomes.length > 0 && (
            <p className="text-xs text-foreground-muted">
              Period {period} has {subjectName} with no teacher on {whenText(facts.becomes)}; it becomes {teacher.name}'s.
            </p>
          )}
          {/* An empty period of another teacher's subject (2026-12-26, the owner: "sirf yeh line"): saved without a question, said here. */}
          {facts?.owner && handoff.length === 0 && subjectId && facts.adds > 0 && (
            <p className="text-xs text-foreground-muted">
              {subjectName} stays {facts.owner.name}'s; {teacher.name} teaches {row.days.length === 1 ? "this period" : "these periods"}.
            </p>
          )}
          {handoff.length > 0 && (
            <p className="rounded-lg border border-primary/25 bg-primary-soft/50 px-3 py-2 text-sm text-foreground">
              Period {period} is {subjectName}: {byKey(handoff, (h) => h.teacherId ?? "").map(({ item, when }) => `${nameOfTeacher(item.teacherId) ?? "no teacher"} on ${whenText(when)}`).join(", ")}.
            </p>
          )}
          {facts && subjectId && (handoff.length > 0 ? otherTaken : facts.taken).length > 0 && (
            <Question
              tone="danger"
              text={`Period ${period} is ${byKey(handoff.length > 0 ? otherTaken : facts.taken, (t) => `${t.subjectName}|${t.teacherName}`).map(({ item, when }) => `${item.subjectName}${item.teacherName ? ` (${item.teacherName})` : ""} on ${whenText(when)}`).join(", ")}.`}
              tick={`Take it off and give it to ${teacher.name}`}
              checked={replace}
              onCheck={setReplace}
            />
          )}
          {facts && subjectId && !choices.find((c) => c.value === subjectId && c.kind === "class") && facts.adds > 0 && (
            <p className="text-xs text-foreground-muted">
              {subjectName} is added to this class with {plural(facts.perWeekAfter, "period")} a week.
            </p>
          )}
          {facts && facts.perWeekAfter > facts.perWeek && facts.perWeek > 0 && (
            <p className="text-xs text-foreground-muted">
              The subject will have {facts.perWeekAfter} periods a week in this class (it had {facts.perWeek}).
            </p>
          )}
          {(shown.length > 0 || failure) && (
            <ul key={shake} role="alert" className="shake space-y-1 rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
              {[...shown, ...(failure ? [failure] : [])].map((p) => (
                <li key={p} className="flex items-start gap-1.5">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {p}
                </li>
              ))}
            </ul>
          )}
        </div>
      }
      actions={
        <>
          <CancelButton onClose={onClose} disabled={saving} />
          <Button onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    />
  );
}

/** A red (or amber) line saying what is in the way, with the one tick that settles it. */
function Question({ tone, text, tick, checked, onCheck }: { tone: "danger" | "warning"; text: string; tick: string; checked: boolean; onCheck: (on: boolean) => void }) {
  return (
    <div className={cn("space-y-1.5 rounded-lg border px-3 py-2", tone === "danger" ? "border-danger/30 bg-danger-soft/60" : "border-warning/40 bg-warning-soft")}>
      <p className={cn("text-sm font-medium", tone === "danger" ? "text-danger" : "text-warning")}>{text}</p>
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
        <input type="checkbox" className="size-4 accent-primary" checked={checked} onChange={(e) => onCheck(e.target.checked)} />
        {tick}
      </label>
    </div>
  );
}
