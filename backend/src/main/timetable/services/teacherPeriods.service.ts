import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Allotment } from "../../subjects/models/Allotment";
import { AllotmentService } from "../../subjects/services/allotment.service";
import { DAY_NAMES, TIMETABLE_WEEKS } from "../constants";
import { Timetable } from "../models/Timetable";
import type { TeacherPeriodsInput, TeacherPeriodsManyInput, TeacherPeriodsRemoveInput } from "../schemas/timetable.schemas";
import { clock12 } from "../time";
import { analyse, type AllotmentInfo, type CellIn, type Issue } from "./checker";
import { canon, clashError, GridService, type GridView } from "./grid.service";
import { resolveUnit, type Unit } from "./unit";
import { busyFrom, loadWorld, unitDays, unitKey, checksOf, type World } from "./world";

const invalid = (path: string, message: string) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path, message }]);
const ALL_WEEKS: readonly number[] = TIMETABLE_WEEKS;

/** One week of what a row will do to its class. */
interface WeekPlan {
  week: number;
  /** The class's timetable of that week as it will be. */
  cells: CellIn[];
  added: number;
  /** The periods of the subject already there that become this teacher's (another teacher's week, ticked). */
  given: number;
  /** Every period the teacher will have in the class that week with the subject (the new ones, and the subject's own when it becomes theirs). */
  slots: { day: number; period: number }[];
}

/** What one class's subject will get, checked and not yet kept. */
interface Plan {
  unit: Unit;
  key: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  /** The weeks the row changes or reaches, in order, each as it will be. */
  weeks: WeekPlan[];
  /** The weeks the row was asked for. */
  asked: number[];
  /** Whether the teacher becomes the subject's teacher in the class's list (every week), or teaches only the periods of these weeks. */
  makeMain: boolean;
  /** The teacher the class's list names after the row (this teacher when `makeMain`, else the one it had). */
  mainAfter: string | null;
  /** The periods a week the subject will have, and whether that must be sent to the class's list (a new subject, or more than it had). */
  periodsAfter: number;
  sendPeriods: boolean;
}

type Entry = Omit<TeacherPeriodsInput, "teacherId"> & { teacherId: string };
type Worlds = (week: number) => Promise<World>;

/**
 * A teacher is given a class from their page, with the days and periods (2026-11-13): the subject goes to the teacher and its periods go
 * into the class's timetable, in **one request**. Everything is checked before anything is written (the teacher is the school's and
 * teaching, a period the class uses for another subject is refused, the teacher must be free and come at each period, the subject cannot be
 * given more periods than it has a week); a refusal leaves the subject's teacher and the timetable as they were.
 *
 * 2026-12-26 (the owner, the teacher's Assign class window): a period the class uses for another subject is given to this one when the school
 * ticked it (`replace`; the other subject loses that period), and a subject another teacher teaches in the class is taken over only when the
 * school ticked that (`takeSubject`; its periods there go with it). Several classes are given at once by `assignMany`.
 *
 * **Weeks** (2026-12-26, the owner: "ho sakta hai Asha Verma sirf starting ke 2 week tak padhaye, 3 aur 4 kisi aur teacher ko de to dikkat na aaye"):
 * a row is for some of Week 1 to 4 (every week when not said). A row for every week works as above, and reaches the weeks that have a timetable
 * of their own too. A row for some weeks puts the periods in those weeks only; the other weeks keep what they have (a week that followed Week 1
 * gets a timetable of its own for that). When the subject already has a teacher in the class's list, that teacher stays (nobody is asked to give
 * it up) and these lessons name this teacher, so another teacher can have the same period in the other weeks.
 */
export class TeacherPeriodsService {
  static async assign(tenantId: string, userId: string, input: TeacherPeriodsInput): Promise<GridView> {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    const cache = new Map<number, Promise<World>>();
    const worlds: Worlds = (week) => {
      if (!cache.has(week)) cache.set(week, loadWorld(tenantId, unit.yearId, { week }));
      return cache.get(week)!;
    };
    // One class: what is wrong is said as the checks say it (no row to point at).
    const plan = await TeacherPeriodsService.plan(worlds, unit, input);
    const kept = await TeacherPeriodsService.snapshot(tenantId, unit);
    try {
      await TeacherPeriodsService.writeList(tenantId, userId, plan);
      await TeacherPeriodsService.writeWeeks(tenantId, userId, unit, worlds, new Map(plan.weeks.filter((w) => plan.asked.includes(w.week)).map((w) => [w.week, w.cells])));
    } catch (err) {
      await TeacherPeriodsService.putBack(tenantId, kept);
      throw err;
    }
    return GridService.reload(tenantId, unit, 1);
  }

  /**
   * Several classes for one teacher (2026-12-26): every row is checked first, against what is stored and against the other rows (the teacher is
   * never in two classes at once, week by week); a refusal says every row that cannot be kept and nothing is written. Then the rows are kept; if
   * one still fails (another person saved the same teacher a moment before), what was changed is put back.
   */
  static async assignMany(
    tenantId: string,
    userId: string,
    teacherId: string,
    input: TeacherPeriodsManyInput
  ): Promise<{ saved: { label: string; subjectName: string; periods: number; weeks: number[] }[] }> {
    const cache = new Map<string, Promise<World>>();
    const worldsOf =
      (unit: Unit): Worlds =>
      (week) => {
        const at = `${unit.yearId.toString()}:${week}`;
        if (!cache.has(at)) cache.set(at, loadWorld(tenantId, unit.yearId, { week }));
        return cache.get(at)!;
      };
    const plans: Plan[] = [];
    const problems: { path: string; message: string; code?: string }[] = [];
    let conflict = false;
    // A class in two rows: the second row is planned on what the first will leave, week by week, and on who the first made the subject's teacher.
    const planned = new Map<string, Map<number, CellIn[]>>();
    const mains = new Map<string, Map<string, string | null>>();
    for (const [i, entry] of input.entries.entries()) {
      try {
        const unit = await resolveUnit(tenantId, entry.classId, entry.sectionId);
        const key = unitKey(unit.classId, unit.sectionId);
        const plan = await TeacherPeriodsService.plan(worldsOf(unit), unit, { ...entry, teacherId }, planned.get(key), mains.get(key));
        const weeks = planned.get(key) ?? new Map<number, CellIn[]>();
        for (const w of plan.weeks) if (plan.asked.includes(w.week)) weeks.set(w.week, w.cells);
        planned.set(key, weeks);
        mains.set(key, new Map(mains.get(key) ?? []).set(plan.subjectId, plan.mainAfter));
        plans.push(plan);
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        if (err.statusCode !== 400) conflict = true;
        const said = Array.isArray(err.details) && err.details.length > 0 ? (err.details as { message: string; code?: string }[]) : [{ message: err.message }];
        for (const d of said) problems.push({ path: `entries.${i}`, message: d.message, ...(d.code ? { code: d.code } : err.code ? { code: err.code } : {}) });
      }
    }

    // The teacher in two of these rows at once (two classes, or one class twice), in the same week: said with both, by day and week.
    for (let a = 0; a < plans.length; a += 1) {
      for (let b = a + 1; b < plans.length; b += 1) {
        const first = plans[a];
        const second = plans[b];
        const world = await worldsOf(first.unit)(1);
        const spanOf = (p: Plan, day: number, period: number) => unitDays(world, p.unit.classId).find((d) => d.day === day)?.periods.find((s) => s.period === period);
        let said = false;
        for (const wa of first.weeks) {
          const wb = second.weeks.find((w) => w.week === wa.week);
          if (!wb || said) continue;
          for (const s of wa.slots) {
            const one = spanOf(first, s.day, s.period);
            const other = wb.slots
              .filter((t) => t.day === s.day)
              .find((t) => {
                const two = spanOf(second, t.day, t.period);
                return one && two && one.start < two.end && two.start < one.end;
              });
            if (!one || !other) continue;
            conflict = true;
            said = true;
            problems.push({
              path: `entries.${b}`,
              code: "TEACHER_BUSY",
              message: `${first.teacherName} would be in ${first.unit.label} (${first.subjectName}) and ${second.unit.label} (${second.subjectName}) together on ${DAY_NAMES[s.day]}, ${clock12(one.start)}${first.asked.length === ALL_WEEKS.length && second.asked.length === ALL_WEEKS.length ? "" : `, in Week ${wa.week}`}`,
            });
            break;
          }
        }
      }
    }
    if (problems.length > 0) {
      const message = problems.length === 1 ? problems[0].message : `${problems[0].message} (and ${problems.length - 1} more)`;
      throw conflict ? ApiError.conflict(message, problems[0].code ?? "TIMETABLE_CLASHES", problems) : ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", problems);
    }

    // Kept: first every class's list (who teaches the subject, its periods a week), then each class's weeks. What each class had is held to be
    // put back if anything fails.
    const before = new Map<string, Awaited<ReturnType<typeof TeacherPeriodsService.snapshot>>>();
    let at = 0;
    try {
      for (const plan of plans) if (!before.has(plan.key)) before.set(plan.key, await TeacherPeriodsService.snapshot(tenantId, plan.unit));
      for (const [i, plan] of plans.entries()) {
        at = i;
        await TeacherPeriodsService.writeList(tenantId, userId, plan);
      }
      for (const [key, unit] of new Map(plans.map((p) => [p.key, p.unit]))) {
        at = plans.findIndex((p) => p.key === key);
        await TeacherPeriodsService.writeWeeks(tenantId, userId, unit, worldsOf(unit), planned.get(key)!);
      }
    } catch (err) {
      for (const kept of [...before.values()].reverse()) await TeacherPeriodsService.putBack(tenantId, kept);
      // Said under the row that failed (every row was checked, so this is another save that came first).
      if (err instanceof ApiError) {
        const said = Array.isArray(err.details) && err.details.length > 0 ? (err.details as { message: string; code?: string }[]) : [{ message: err.message }];
        err.details = said.map((d) => ({ path: `entries.${at}`, message: d.message, ...(d.code ? { code: d.code } : {}) }));
      }
      throw err;
    }
    return {
      saved: plans.map((p) => ({ label: p.unit.label, subjectName: p.subjectName, periods: Math.max(0, ...p.weeks.filter((w) => p.asked.includes(w.week)).map((w) => w.added + w.given)), weeks: p.asked })),
    };
  }

  /**
   * The checks of one row, week by week, on `base` (the class's weeks as the rows before left them) or what is stored. `mainsBefore`: who the
   * class's list names for a subject after those rows. Throws what is wrong; writes nothing.
   */
  private static async plan(worlds: Worlds, unit: Unit, input: Entry, base?: Map<number, CellIn[]>, mainsBefore?: Map<string, string | null>): Promise<Plan> {
    const world = await worlds(1);
    const key = unitKey(unit.classId, unit.sectionId);
    const days = unitDays(world, unit.classId);
    if (days.length === 0) throw ApiError.conflict(`${unit.label} has no timing yet. Set the school's timings first.`, "NO_TIMING");

    const teacher = world.teachers.get(input.teacherId);
    if (!teacher) throw invalid("teacherId", "Choose a teacher from your school's list");
    if (!teacher.isActive) throw invalid("teacherId", `${teacher.name} is no longer teaching here`);

    const subject = world.subjects.get(input.subjectId);
    if (!subject) throw invalid("subjectId", "Choose a subject from your school's list");
    const asked = [...new Set(input.weeks ?? ALL_WEEKS)].sort((a, b) => a - b);
    const everyWeek = ALL_WEEKS.every((w) => asked.includes(w));
    const studied = world.allotments.get(key)?.get(input.subjectId);
    const mainNow = mainsBefore?.has(input.subjectId) ? (mainsBefore.get(input.subjectId) ?? null) : (studied?.teacherId ?? null);
    const owner = mainNow && mainNow !== input.teacherId ? mainNow : null;
    // Another teacher's subject in this class is taken over only when the school said so (2026-12-26). A row for some weeks leaves it theirs.
    if (owner && everyWeek && !input.takeSubject && !input.keepMain) {
      const other = world.teachers.get(owner)?.name ?? "another teacher";
      throw ApiError.conflict(`${subject.name} of ${unit.label} is taught by ${other}. Tick "Give it to ${teacher.name}" to take it over.`, "SUBJECT_HAS_TEACHER", [
        { path: "takeSubject", message: `${subject.name} of ${unit.label} is taught by ${other}` },
      ]);
    }
    const makeMain = !owner || (everyWeek && !!input.takeSubject && !input.keepMain);
    const mainAfter = makeMain ? input.teacherId : owner;
    // A lesson names its teacher only when the class's list names someone else.
    const lessonTeacher = makeMain ? null : input.teacherId;
    const mainOf = (subjectId: string, rows: Map<string, AllotmentInfo>) => rows.get(subjectId)?.teacherId ?? null;

    const periodsAfter = input.periodsPerWeek ?? studied?.periodsPerWeek ?? (input.slots.length > 0 ? input.slots.length : undefined);
    if (periodsAfter === undefined) throw invalid("periodsPerWeek", `Enter the periods a week: ${unit.label} does not study ${subject.name} yet`);
    const replaceAt = (week: number, day: number, period: number) => (input.replace ?? []).some((s) => s.day === day && s.period === period && (s.week === undefined || s.week === week));
    // The week is said when the row is not for every week, or the week has a timetable of its own (it differs from Week 1).
    const ownWeeks = new Set((world.timetables.get(key)?.ownWeeks ?? []).filter((w) => w > 1));
    const inWeek = (w: number) => (everyWeek && !ownWeeks.has(w) ? "" : ` in Week ${w}`);

    // The class's list before this row (with the rows before it) and after it.
    const listBefore = new Map(world.allotments.get(key) ?? new Map<string, AllotmentInfo>());
    for (const [subjectId, main] of mainsBefore ?? []) {
      const row = listBefore.get(subjectId);
      if (row) listBefore.set(subjectId, { ...row, teacherId: main });
    }
    const after = new Map(listBefore);
    after.set(input.subjectId, { subjectId: input.subjectId, subjectName: subject.name, periodsPerWeek: periodsAfter, blockSize: studied?.blockSize ?? 1, teacherId: mainAfter, group: studied?.group ?? null });
    const teacherOf = (l: { subjectId: string; teacherId: string | null }) => l.teacherId ?? mainOf(l.subjectId, after);

    // Each week of the row: the subject in each chosen period that is free (one that has the subject already stays, and becomes this teacher's).
    const storedOf = async (w: number): Promise<CellIn[]> => (base?.get(w) ?? (await worlds(w)).timetables.get(key)?.cells ?? []).map((c) => ({ ...c, lessons: c.lessons.map((l) => ({ ...l })) }));
    const plans: WeekPlan[] = [];
    for (const w of asked) {
      const cells = await storedOf(w);
      const placedBefore = cells.reduce((sum, c) => sum + c.lessons.filter((l) => l.subjectId === input.subjectId).length, 0);
      let added = 0;
      let given = 0;
      for (const slot of [...input.slots].sort((a, b) => a.day - b.day || a.period - b.period)) {
        const here = cells.find((c) => c.day === slot.day && c.period === slot.period);
        const mine = here?.lessons.find((l) => l.subjectId === input.subjectId);
        if (mine) {
          if (teacherOf(mine) === input.teacherId) {
            // There with no teacher (or the subject's old one): it becomes this teacher's, and is said in what was put in (2026-12-26).
            if ((mine.teacherId ?? mainOf(mine.subjectId, listBefore)) !== input.teacherId) given += 1;
            continue;
          }
          // The subject is there with another teacher named (another week's teacher): it becomes this one's only when the school ticked it.
          if (!replaceAt(w, slot.day, slot.period)) {
            const other = world.teachers.get(teacherOf(mine) ?? "")?.name ?? "another teacher";
            const message = `${DAY_NAMES[slot.day]} period ${slot.period} already has ${subject.name} with ${other}${inWeek(w)}`;
            throw ApiError.conflict(message, "PERIOD_TAKEN", [{ path: "slots", message }]);
          }
          mine.teacherId = lessonTeacher;
          given += 1;
          continue;
        }
        if (here && here.lessons.length > 0) {
          if (replaceAt(w, slot.day, slot.period)) {
            here.lessons = [{ subjectId: input.subjectId, teacherId: lessonTeacher, room: null }];
            added += 1;
            continue;
          }
          const names = here.lessons.map((l) => world.subjects.get(l.subjectId)?.name ?? "another subject");
          const message = `${DAY_NAMES[slot.day]} period ${slot.period} already has ${names.join(" and ")}${inWeek(w)}`;
          throw ApiError.conflict(message, "PERIOD_TAKEN", [{ path: "slots", message }]);
        }
        cells.push({ day: slot.day, period: slot.period, lessons: [{ subjectId: input.subjectId, teacherId: lessonTeacher, room: null }] });
        added += 1;
      }
      if (placedBefore + added > periodsAfter) {
        const left = Math.max(0, periodsAfter - placedBefore);
        throw invalid(
          "slots",
          `${subject.name} has ${periodsAfter} periods a week and ${placedBefore} ${placedBefore === 1 ? "is" : "are"} in the timetable already${inWeek(w)}: ${left > 0 ? `${left} more can be placed` : "no more can be placed"}`
        );
      }
      // Taken over with the subject (2026-12-26): its periods here that follow the subject's teacher become this teacher's, and are said in what
      // was put in. A period that names its own teacher stays theirs.
      if (owner && makeMain) {
        const chosen = (day: number, period: number) => input.slots.some((x) => x.day === day && x.period === period);
        given += cells.reduce((n, c) => n + (chosen(c.day, c.period) ? 0 : c.lessons.filter((l) => l.subjectId === input.subjectId && !l.teacherId).length), 0);
      }
      cells.sort((a, b) => a.day - b.day || a.period - b.period);
      plans.push({ week: w, cells, added, given, slots: [] });
    }

    // The rules of the timetable, on the new teacher and the new lessons, week by week: only what this change brings new is held against it. When
    // the subject becomes this teacher's, its periods in the other weeks become theirs too, so those weeks are checked (and kept in the plan) as well.
    const changesMain = mainAfter !== mainNow;
    for (const w of changesMain ? ALL_WEEKS.filter((x) => !asked.includes(x)) : []) plans.push({ week: w, cells: await storedOf(w), added: 0, given: 0, slots: [] });
    plans.sort((a, b) => a.week - b.week);
    const issues: Issue[] = [];
    for (const p of plans) {
      const there = await worlds(p.week);
      const stored = await storedOf(p.week);
      const busy = busyFrom(there, key);
      const errorsOf = (list: CellIn[], rows: Map<string, AllotmentInfo>): Issue[] =>
        analyse({ days: unitDays(there, unit.classId), cells: list, allotments: rows, teachers: there.teachers, busy, ...checksOf(there, key) }).issues.filter((i) => i.level === "error");
      const known = new Set(errorsOf(stored, listBefore).map((e) => `${e.code}:${e.day}:${e.period}`));
      for (const e of errorsOf(p.cells, after)) if (!known.has(`${e.code}:${e.day}:${e.period}`)) {
          const said = inWeek(p.week) === "" ? e : { ...e, message: `In Week ${p.week}: ${e.message}` };
          // The weeks that follow Week 1 have the same clash: it is said once.
          if (!issues.some((x) => x.code === said.code && x.day === said.day && x.period === said.period && x.message === said.message)) issues.push(said);
        }
      p.slots = p.cells.filter((c) => c.lessons.some((l) => l.subjectId === input.subjectId && teacherOf(l) === input.teacherId)).map((c) => ({ day: c.day, period: c.period }));
    }
    if (issues.length > 0) throw clashError(issues);

    return {
      unit,
      key,
      subjectId: input.subjectId,
      subjectName: subject.name,
      teacherId: input.teacherId,
      teacherName: teacher.name,
      weeks: plans,
      asked,
      makeMain,
      mainAfter,
      periodsAfter,
      sendPeriods: !studied || !!input.periodsPerWeek,
    };
  }

  /** The class's list: the subject goes to the teacher (a subject new to the class is added with its periods), or only its periods a week change. */
  private static async writeList(tenantId: string, userId: string, plan: Plan): Promise<void> {
    if (!plan.makeMain && !plan.sendPeriods) return;
    const unitRef = { classId: plan.unit.classId, sectionId: plan.unit.sectionId };
    await AllotmentService.assignTeacher(tenantId, { ...unitRef, subjectId: plan.subjectId, teacherId: plan.mainAfter, ...(plan.sendPeriods ? { periodsPerWeek: plan.periodsAfter } : {}) }, userId);
  }

  /**
   * A class's weeks as the rows leave them (`targets`: the weeks they changed). A week that followed Week 1 and must now differ from it is first
   * given a timetable of its own (what it had), so the save of Week 1 does not reach it; then Week 1 is saved, then each week of its own that
   * changed. Each save checks its week again. A week left just like Week 1 follows it again (the save does that).
   */
  private static async writeWeeks(tenantId: string, userId: string, unit: Unit, worlds: Worlds, targets: Map<number, CellIn[]>): Promise<void> {
    const key = unitKey(unit.classId, unit.sectionId);
    const stored = (await worlds(1)).timetables.get(key);
    const own = new Set((stored?.ownWeeks ?? []).filter((w) => w > 1));
    const now = new Map<number, CellIn[]>();
    for (const w of ALL_WEEKS) now.set(w, (await worlds(w)).timetables.get(key)?.cells ?? []);
    const target = (w: number) => targets.get(w) ?? now.get(w)!;
    const unitRef = { classId: unit.classId, sectionId: unit.sectionId };
    const filter = { tenantId: new Types.ObjectId(tenantId), academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null };

    const weekOne = target(1);
    for (const w of ALL_WEEKS.filter((x) => x > 1 && !own.has(x))) {
      if (canon(target(w)) === canon(weekOne)) continue;
      await GridService.upsert({ ...filter, week: w }, { $set: { cells: GridService.toDocument(now.get(w)!), style: stored?.style ?? "subjects", updatedBy: new Types.ObjectId(userId) } });
      own.add(w);
    }
    if (canon(weekOne) !== canon(now.get(1)!)) await GridService.save(tenantId, userId, { ...unitRef, week: 1, cells: weekOne });
    for (const w of [...own].sort((a, b) => a - b)) {
      if (!targets.has(w) || canon(target(w)) === canon(now.get(w)!)) continue;
      await GridService.save(tenantId, userId, { ...unitRef, week: w, cells: target(w) });
    }
  }

  /**
   * The teacher's periods of a subject in a class are taken out, in every week, and left empty (2026-12-26, the owner: "period khaali ho jaaye"):
   * the lessons they teach there (the ones that name them, and those that follow them as the subject's teacher). `slots`: only those periods.
   * The subject stays in the class's list with its teacher. How many periods a week went.
   */
  static async remove(tenantId: string, userId: string, teacherId: string, input: TeacherPeriodsRemoveInput): Promise<{ removed: number }> {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    const key = unitKey(unit.classId, unit.sectionId);
    const cache = new Map<number, Promise<World>>();
    const worlds: Worlds = (week) => {
      if (!cache.has(week)) cache.set(week, loadWorld(tenantId, unit.yearId, { week }));
      return cache.get(week)!;
    };
    const picked = (day: number, period: number) => !input.slots || input.slots.some((s) => s.day === day && s.period === period);
    const targets = new Map<number, CellIn[]>();
    let removed = 0;
    for (const w of ALL_WEEKS) {
      const world = await worlds(w);
      const main = world.allotments.get(key)?.get(input.subjectId)?.teacherId ?? null;
      let here = 0;
      const cells = (world.timetables.get(key)?.cells ?? [])
        .map((c) => {
          if (!picked(c.day, c.period)) return { ...c, lessons: c.lessons.map((l) => ({ ...l })) };
          const lessons = c.lessons.filter((l) => !(l.subjectId === input.subjectId && (l.teacherId ?? main) === teacherId));
          here += c.lessons.length - lessons.length;
          return { ...c, lessons: lessons.map((l) => ({ ...l })) };
        })
        .filter((c) => c.lessons.length > 0);
      removed = Math.max(removed, here);
      targets.set(w, cells);
    }
    if (removed === 0) throw ApiError.conflict(`${unit.label} has no such period of this teacher.`, "NO_LESSON");
    const kept = await TeacherPeriodsService.snapshot(tenantId, unit);
    try {
      await TeacherPeriodsService.writeWeeks(tenantId, userId, unit, worlds, targets);
    } catch (err) {
      await TeacherPeriodsService.putBack(tenantId, kept);
      throw err;
    }
    return { removed };
  }

  /** What a class has now (every week's timetable and its list of subjects), to be put back if a later row fails. */
  private static async snapshot(tenantId: string, unit: Unit) {
    const filter = { tenantId: new Types.ObjectId(tenantId), academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null };
    const [timetables, allotments] = await Promise.all([Timetable.find(filter).lean(), Allotment.find(filter).lean()]);
    return { filter, timetables, allotments };
  }

  private static async putBack(_tenantId: string, kept: Awaited<ReturnType<typeof TeacherPeriodsService.snapshot>>): Promise<void> {
    await Timetable.deleteMany(kept.filter);
    if (kept.timetables.length > 0) await Timetable.insertMany(kept.timetables);
    await Allotment.deleteMany(kept.filter);
    if (kept.allotments.length > 0) await Allotment.insertMany(kept.allotments);
  }
}
