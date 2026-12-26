import { DAY_NAMES, MAX_PERIODS_PER_WEEK } from "../constants/timetable";
import type { GridView, TeacherPeriodsEntry } from "../types";
import { clock12 } from "./clock";
import { clockToMinutes } from "./timings";

/**
 * The teacher's Assign class window (2026-12-26, a school asked: "teacher par jaayein, use line se batayein kaunsi class mein kaunsa period kis
 * subject ka"): each row is a class, a subject, one period, the days it is on and the weeks of the month (2026-12-26, the owner: "ho sakta hai
 * Asha sirf starting ke 2 week tak padhaye"). What a row would do is worked out here from the class's timetable of each of those weeks (its
 * `GridView`), so the window says it before Save, in the words the server uses when it refuses.
 */
export interface PeriodRow {
  key: string;
  /** `classId|sectionId` ("none" for a class without sections); "" until chosen. */
  unit: string;
  subjectId: string;
  /** 0 until chosen. */
  period: number;
  days: number[];
  /** Week 1 to 4 of the month; all four at first. */
  weeks: number[];
  /** The tick under "this period is another subject's": give those periods to this one. */
  replace: boolean;
  /** The tick under "this subject is another teacher's": give it to this one (a row for every week only). */
  take: boolean;
  /** The period and day came from a box of the teacher's timetable (2026-12-26): choosing the class keeps them. */
  pinned?: boolean;
  /** Only these periods (the How long question, 2026-12-26): the subject keeps its teacher even when the row is for every week. */
  keepMain?: boolean;
}

export const ALL_WEEKS = [1, 2, 3, 4] as const;
export const everyWeek = (weeks: readonly number[]) => ALL_WEEKS.every((w) => weeks.includes(w));

export const unitValue = (classId: string, sectionId: string | null) => `${classId}|${sectionId ?? "none"}`;
export const unitOf = (value: string) => {
  const [classId, section] = value.split("|");
  return { classId, sectionId: section === "none" ? null : section };
};
/** The argument of the class's timetable of a week (Week 1 without `week`, the same read the class's page makes). */
export const gridRefOf = (value: string, week: number) => (week > 1 ? { ...unitOf(value), week } : unitOf(value));

/** A day of a week. */
export interface WeekDay {
  week: number;
  day: number;
}

export interface RowFacts {
  /** The days the class has school, in order. */
  schoolDays: number[];
  /** Each period of the class with its time (on its first school day: every day has one timing). */
  periods: { value: string; label: string }[];
  /** The time of the chosen period, said once ("10:55 AM–11:45 AM"). */
  time: string | null;
  /** The subject's teacher in this class when it is someone else, and how many of its periods would come with it (those that follow the subject's teacher, in the week with the most). */
  owner: { name: string; periods: number } | null;
  /** The weeks and days the period has another subject: with what, and whose. */
  taken: (WeekDay & { subjectName: string; teacherName: string | null })[];
  /** The weeks and days the period already has this subject with this teacher (nothing to add there). */
  already: WeekDay[];
  /** The weeks and days the period has this subject with no teacher (2026-12-26): it becomes this teacher's. */
  becomes: WeekDay[];
  /** The weeks and days the teacher is in another class at that time. */
  busy: (WeekDay & { where: string; subjectName: string })[];
  /** The subject's own periods here (when it is another teacher's and is taken over) at which the teacher is in another class. */
  takeBusy: (WeekDay & { period: number; where: string; subjectName: string })[];
  /** The days the teacher does not come. */
  off: number[];
  /** The days the class has no such period. */
  missing: number[];
  /** The periods the row adds to the class's timetable in a week (the most of its weeks). */
  adds: number;
  /** The subject's periods a week now, and what they will be. */
  perWeek: number;
  perWeekAfter: number;
}

const minutes = (clock: string) => clockToMinutes(clock) ?? 0;

/** A period's start and end on a day, in minutes, or null when the class has no such period that day. */
export function spanOf(grid: GridView, day: number, period: number): { start: number; end: number } | null {
  const slot = grid.days.find((d) => d.day === day)?.slots.find((s) => s.period === period);
  return slot ? { start: minutes(slot.start), end: minutes(slot.end) } : null;
}

/** Who teaches a lesson: the one it names, else the one the class's list names for the subject. */
const teacherOfLesson = (grid: GridView, l: { subjectId: string; teacherId: string | null }) => l.teacherId ?? grid.allotments.find((a) => a.subjectId === l.subjectId)?.teacherId ?? null;

/** `grids`: the class's timetable of each week of the row (every one read). */
export function rowFacts(row: PeriodRow, grids: ReadonlyMap<number, GridView>, teacherId: string): RowFacts | null {
  const first = grids.get(1) ?? [...grids.values()][0];
  if (!first || row.weeks.some((w) => !grids.has(w))) return null;
  const schoolDays = first.days.map((d) => d.day);
  const day1 = first.days[0];
  const periods = (day1?.slots ?? []).filter((s) => s.period !== null).map((s) => ({ value: String(s.period), label: `Period ${s.period} · ${clock12(s.start)}–${clock12(s.end)}` }));
  const firstSlot = day1?.slots.find((s) => s.period === row.period);
  const allotment = first.allotments.find((a) => a.subjectId === row.subjectId);
  const nameOf = (id: string | null) => (id ? (first.teachers.find((t) => t.id === id)?.name ?? null) : null);
  const ownerId = allotment?.teacherId && allotment.teacherId !== teacherId ? allotment.teacherId : null;
  const perWeek = allotment?.periodsPerWeek ?? 0;
  const me = first.teachers.find((t) => t.id === teacherId);
  const all = everyWeek(row.weeks);
  // The lessons will name this teacher (some weeks, or only these periods), or the subject becomes theirs.
  const naming = !all || !!row.keepMain;

  const taken: RowFacts["taken"] = [];
  const already: WeekDay[] = [];
  const becomes: WeekDay[] = [];
  const busy: RowFacts["busy"] = [];
  const off = row.period > 0 ? row.days.filter((d) => me?.offDays.includes(d)) : [];
  const missing = row.period > 0 ? row.days.filter((d) => !spanOf(first, d, row.period)) : [];
  let adds = 0;
  let perWeekAfter = perWeek;
  for (const week of row.weeks) {
    const grid = grids.get(week)!;
    let here = 0;
    let fresh = 0;
    if (row.period > 0) {
      for (const day of row.days) {
        if (!spanOf(grid, day, row.period)) continue;
        const cell = grid.cells.find((c) => c.day === day && c.period === row.period);
        const mine = cell?.lessons.find((l) => l.subjectId === row.subjectId);
        // Who will teach the lesson already there: the one it names, else the subject's teacher; a row for every week, or a subject with no
        // teacher (2026-12-26: it becomes theirs, as the server does), makes it this teacher.
        if (mine && (mine.teacherId ?? (naming && ownerId ? teacherOfLesson(grid, mine) : teacherId)) === teacherId) {
          if ((mine.teacherId ?? teacherOfLesson(grid, mine)) === teacherId) already.push({ week, day });
          else {
            // There with no teacher: nothing is added to the class, but the period becomes this teacher's.
            becomes.push({ week, day });
            here += 1;
          }
          continue;
        }
        // Another subject, or this subject with another teacher (another week's): asked about with the same tick.
        const other = mine ?? cell?.lessons[0];
        if (other) {
          const otherAllotment = grid.allotments.find((a) => a.subjectId === other.subjectId);
          taken.push({ week, day, subjectName: otherAllotment?.subjectName ?? "another subject", teacherName: nameOf(teacherOfLesson(grid, other)) });
        }
        const elsewhere = grid.busy.find((b) => b.teacherId === teacherId && b.day === day && b.period === row.period);
        if (elsewhere) busy.push({ week, day, where: elsewhere.where, subjectName: elsewhere.subjectName });
        here += 1;
        if (!mine) fresh += 1;
      }
    }
    adds = Math.max(adds, here);
    perWeekAfter = Math.max(perWeekAfter, (grid.stats.placed[row.subjectId] ?? 0) + fresh);
  }
  // Taken over, the subject's periods here become the teacher's too, in every week: one at a time they are in another class cannot be.
  const takeBusy: RowFacts["takeBusy"] = [];
  if (ownerId && row.take && all && !row.keepMain) {
    for (const week of row.weeks) {
      const grid = grids.get(week)!;
      for (const cell of grid.cells) {
        if (!cell.lessons.some((l) => l.subjectId === row.subjectId && !l.teacherId)) continue;
        const elsewhere = grid.busy.find((b) => b.teacherId === teacherId && b.day === cell.day && b.period === cell.period);
        if (elsewhere) takeBusy.push({ week, day: cell.day, period: cell.period, where: elsewhere.where, subjectName: elsewhere.subjectName });
      }
    }
  }
  return {
    schoolDays,
    takeBusy,
    periods,
    time: firstSlot ? `${clock12(firstSlot.start)}–${clock12(firstSlot.end)}` : null,
    owner: ownerId ? { name: nameOf(ownerId) ?? "Another teacher", ...ownerPeriods(row, grids) } : null,
    taken,
    already,
    becomes,
    busy,
    off,
    missing,
    adds,
    perWeek,
    perWeekAfter,
  };
}

/** The subject's periods besides the row's own that follow its teacher (they would come with it), in the week with the most. */
function ownerPeriods(row: PeriodRow, grids: ReadonlyMap<number, GridView>) {
  let periods = 0;
  for (const week of row.weeks) {
    const grid = grids.get(week);
    if (!grid) continue;
    let here = 0;
    for (const c of grid.cells) {
      if (c.period === row.period && row.days.includes(c.day)) continue;
      for (const l of c.lessons) {
        if (l.subjectId !== row.subjectId) continue;
        if (!l.teacherId) here += 1;
      }
    }
    periods = Math.max(periods, here);
  }
  return { periods };
}

/** "Monday", "Monday and Wednesday", "Monday to Saturday", "Monday to Wednesday and Friday": days one after the other said as a run (as the server says them). */
export function daysText(days: readonly number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const runs: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    runs.push(j - i >= 2 ? `${DAY_NAMES[sorted[i]]} to ${DAY_NAMES[sorted[j]]}` : j === i + 1 ? `${DAY_NAMES[sorted[i]]}, ${DAY_NAMES[sorted[j]]}` : DAY_NAMES[sorted[i]]);
    i = j + 1;
  }
  const parts = runs.flatMap((r) => r.split(", "));
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** "Week 1", "Week 1 and 2", "Week 1, 2 and 4". */
export function weeksText(weeks: readonly number[]): string {
  const list = [...new Set(weeks)].sort((a, b) => a - b);
  return list.length <= 1 ? `Week ${list[0] ?? 1}` : `Week ${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/**
 * When something is: "Monday to Saturday", "Monday to Saturday in Week 3 and 4", "Monday in Week 1 and Tuesday in Week 2". The weeks are left out
 * when it is every week.
 */
export function whenText(items: readonly WeekDay[]): string {
  const weeksOfDay = new Map<number, Set<number>>();
  for (const it of items) weeksOfDay.set(it.day, (weeksOfDay.get(it.day) ?? new Set()).add(it.week));
  const groups = new Map<string, { weeks: number[]; days: number[] }>();
  for (const [day, set] of weeksOfDay) {
    const weeks = [...set].sort((a, b) => a - b);
    const key = weeks.join(",");
    const g = groups.get(key) ?? { weeks, days: [] };
    g.days.push(day);
    groups.set(key, g);
  }
  const parts = [...groups.values()].map((g) => `${daysText(g.days)}${everyWeek(g.weeks) ? "" : ` in ${weeksText(g.weeks)}`}`);
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** Items of the same kind on several weeks and days, as one line each: `key` says which go together. */
export function byKey<T extends WeekDay>(items: readonly T[], key: (item: T) => string): { item: T; when: WeekDay[] }[] {
  const groups = new Map<string, { item: T; when: WeekDay[] }>();
  for (const it of items) {
    const g = groups.get(key(it)) ?? { item: it, when: [] };
    g.when.push({ week: it.week, day: it.day });
    groups.set(key(it), g);
  }
  return [...groups.values()];
}

/**
 * What stops a row from being saved, in the order the window says it (each a sentence). `teacherName` is the teacher the window is for. The
 * two questions (another subject's period, another teacher's subject) stop it only until their tick is ticked.
 */
export function rowProblems(row: PeriodRow, facts: RowFacts | null, teacherName: string, subjectName = "This subject"): string[] {
  if (!row.unit) return ["Choose the class"];
  const list: string[] = [];
  if (row.weeks.length === 0) list.push("Choose the weeks");
  if (!facts) return list;
  if (!row.subjectId) list.push("Choose the subject");
  if (!row.period) list.push("Choose the period");
  if (row.days.length === 0) list.push("Choose the days");
  if (list.length > 0) return list;
  if (facts.missing.length > 0) list.push(`The class has no period ${row.period} on ${daysText(facts.missing)}`);
  if (facts.off.length > 0) list.push(`${teacherName} does not come on ${daysText(facts.off)}`);
  for (const { item, when } of byKey(facts.busy, (b) => `${b.where}|${b.subjectName}`)) list.push(`${teacherName} is teaching ${item.where} (${item.subjectName}) at that time on ${whenText(when)}`);
  if (facts.taken.length > 0 && !row.replace) list.push(`Tick "Take it off" above, or choose another period, other days or other weeks`);
  // Taking the subject over brings its periods here too: one line for each period and other class (2026-12-26, the owner asked what six such lines meant).
  for (const { item, when } of byKey(facts.takeBusy, (b) => `${b.period}|${b.where}|${b.subjectName}`)) {
    list.push(`Taking ${subjectName} also gives ${teacherName} its period ${item.period} here on ${whenText(when)}, but ${teacherName} is in ${item.where} (${item.subjectName}) then. Untick "Take it from ${facts.owner?.name ?? "them"}", or move those periods first`);
  }
  if (facts.owner && everyWeek(row.weeks) && !row.take && !row.keepMain) list.push(`Tick "Take it from ${facts.owner.name}" above, untick a week, or choose another subject`);
  if (facts.perWeekAfter > MAX_PERIODS_PER_WEEK) list.push(`A subject has up to ${MAX_PERIODS_PER_WEEK} periods a week`);
  if (facts.adds === 0 && facts.already.length > 0) list.push(`It is in period ${row.period} on those days already`);
  return list;
}

/** The periods a row gives the teacher, week by week: its days at its period, and the subject's own periods in the class when it is taken over. */
function teaching(row: PeriodRow, grids: ReadonlyMap<number, GridView>): (WeekDay & { period: number; own: boolean })[] {
  const list: (WeekDay & { period: number; own: boolean })[] = [];
  for (const week of row.weeks) {
    const grid = grids.get(week);
    if (!grid) continue;
    if (row.period) for (const day of row.days) list.push({ week, day, period: row.period, own: false });
    if (row.take && everyWeek(row.weeks)) {
      for (const c of grid.cells) {
        if (c.lessons.some((l) => l.subjectId === row.subjectId && !l.teacherId) && !list.some((s) => s.week === week && s.day === c.day && s.period === c.period)) list.push({ week, day: c.day, period: c.period, own: true });
      }
    }
  }
  return list;
}

/** Two rows that would put the teacher in two places at once, in the same week: the later row says it, with the earlier one's class and time. */
export function rowOverlaps(rows: readonly PeriodRow[], grids: readonly ReadonlyMap<number, GridView>[], labelOf: (unit: string) => string): Map<number, string> {
  const said = new Map<number, string>();
  for (let b = 1; b < rows.length; b += 1) {
    for (let a = 0; a < b && !said.has(b); a += 1) {
      const ga = grids[a];
      const gb = grids[b];
      const mine = teaching(rows[b], gb);
      // Every day and week the two rows meet (2026-12-26: "Monday" alone was said when they met Monday to Saturday).
      const hits: { s: (typeof mine)[number]; t: (typeof mine)[number]; one: { start: number; end: number } }[] = [];
      for (const s of teaching(rows[a], ga)) {
        const one = ga.get(s.week) ? spanOf(ga.get(s.week)!, s.day, s.period) : null;
        const hit = mine.find((t) => {
          const two = t.week === s.week && t.day === s.day && gb.get(t.week) ? spanOf(gb.get(t.week)!, t.day, t.period) : null;
          return one && two && one.start < two.end && two.start < one.end;
        });
        if (one && hit) hits.push({ s, t: hit, one });
      }
      if (hits.length > 0) {
        const { t: first, one } = hits[0];
        const both = everyWeek(rows[a].weeks) && everyWeek(rows[b].weeks);
        const when = both ? daysText([...new Set(hits.map((h) => h.s.day))]) : whenText(hits.map((h) => ({ week: h.s.week, day: h.s.day })));
        const time = `${when}, ${clock12(gridClock(one.start))}–${clock12(gridClock(one.end))}`;
        // A period the subject already has here (taken over with it) is named, so it is not mistaken for the period chosen.
        const subject = (gb.get(1) ?? [...gb.values()][0])?.allotments.find((x) => x.subjectId === rows[b].subjectId)?.subjectName ?? "This subject";
        said.set(
          b,
          first.own
            ? `${subject} already has period ${first.period} here on ${DAY_NAMES[first.day]}: the same time as row ${a + 1} (${labelOf(rows[a].unit)}, ${time}). Change row ${a + 1}, or choose another subject`
            : `Same time as row ${a + 1}: ${labelOf(rows[a].unit)} on ${time}. Choose another period, day or week`
        );
      }
    }
  }
  return said;
}

const gridClock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** What a row sends: its days at its period, its weeks, the taken periods it was told to take, the subject when it was told to, and more periods a week when it needs them. */
export function entryOf(row: PeriodRow, facts: RowFacts): TeacherPeriodsEntry {
  const { classId, sectionId } = unitOf(row.unit);
  const all = everyWeek(row.weeks);
  return {
    classId,
    sectionId,
    subjectId: row.subjectId,
    slots: row.days.map((day) => ({ day, period: row.period })),
    ...(all ? {} : { weeks: [...row.weeks].sort((a, b) => a - b) }),
    ...(row.replace && facts.taken.length > 0 ? { replace: facts.taken.map((t) => ({ day: t.day, period: row.period, week: t.week })) } : {}),
    takeSubject: all && row.take && !row.keepMain,
    ...(all && row.keepMain ? { keepMain: true } : {}),
    ...(facts.perWeekAfter > facts.perWeek ? { periodsPerWeek: facts.perWeekAfter } : {}),
  };
}

/** A week and day where the period already has the row's subject with another teacher (`null`: the subject has no teacher there). */
export interface Handoff extends WeekDay {
  teacherId: string | null;
}

/**
 * A row whose period already has its subject with another teacher (2026-12-26, the owner: "kisi aur ka already hai us period mein, use Asha ko
 * assign kar raha hun, to wahan bhi aana chahiye: only Monday ya only is date ko"), or whose subject is another teacher's in the class (the owner,
 * the same day: "jaise class timetable mein poochhte hain, English Esha Saxena ka tha, ab se Asha ko dena hai ya sirf ... week"): the class
 * timetable's How long question is asked at Save (`asks`). Until it is answered the row is for only these periods (the subject keeps its teacher),
 * and those periods of the subject need no tick of their own; another subject in the period still does (`otherTaken`).
 */
export function withHandoff(base: PeriodRow, grids: ReadonlyMap<number, GridView>, teacherId: string): { handoff: Handoff[]; asks: boolean; otherTaken: RowFacts["taken"]; row: PeriodRow; facts: RowFacts | null } {
  const week1 = grids.get(1);
  const handoff: Handoff[] =
    base.unit && base.subjectId && base.period
      ? base.weeks.flatMap((w) => {
          const g = grids.get(w);
          if (!g) return [];
          return base.days.flatMap((day) => {
            const lesson = g.cells.find((c) => c.day === day && c.period === base.period)?.lessons.find((l) => l.subjectId === base.subjectId);
            const who = lesson ? (lesson.teacherId ?? g.allotments.find((a) => a.subjectId === base.subjectId)?.teacherId ?? null) : null;
            // A subject with no teacher is no handoff (2026-12-26): it simply becomes this teacher's.
            return lesson && who && who !== teacherId ? [{ week: w, day, teacherId: who }] : [];
          });
        })
      : [];
  const baseFacts = base.unit ? rowFacts(base, grids, teacherId) : null;
  if (handoff.length === 0) {
    if (!baseFacts?.owner || !base.subjectId || !base.period) return { handoff, asks: false, otherTaken: baseFacts?.taken ?? [], row: base, facts: baseFacts };
    // An empty period of another teacher's subject (2026-12-26, the owner: "bina sawaal save ho"): this teacher teaches it, the subject stays theirs.
    const row: PeriodRow = { ...base, take: false, keepMain: true };
    return { handoff, asks: false, otherTaken: baseFacts.taken, row, facts: rowFacts(row, grids, teacherId) };
  }
  const subjectName = week1?.allotments.find((a) => a.subjectId === base.subjectId)?.subjectName;
  const otherTaken = (baseFacts?.taken ?? []).filter((t) => t.subjectName !== subjectName);
  const row: PeriodRow = { ...base, keepMain: true, replace: otherTaken.length === 0 ? true : base.replace };
  return { handoff, asks: true, otherTaken, row, facts: rowFacts(row, grids, teacherId) };
}

/**
 * What a row with a handoff sends for the answer to How long: `always`, the subject becomes the teacher's with all its periods (every week);
 * `period`, only these periods (the subject keeps its teacher). The one-day answer is not an entry (it is a one-day change).
 */
export function answeredEntry(row: PeriodRow, facts: RowFacts, scope: "always" | "period"): TeacherPeriodsEntry {
  if (scope === "always") {
    const { keepMain: _k, ...entry } = entryOf({ ...row, weeks: [...ALL_WEEKS], take: true, keepMain: false }, facts);
    return { ...entry, takeSubject: true, replace: row.days.map((day) => ({ day, period: row.period })) };
  }
  return entryOf(row, facts);
}

/**
 * The weeks with a timetable of their own where the row's periods do not have its subject yet (2026-12-26, the owner: "From now on chunne par
 * khaali week ki line dikha do"): **From now on** is every week, so the subject goes there too. A week not read (not ticked) is counted.
 */
export function ownWeeksToFill(row: PeriodRow, grids: ReadonlyMap<number, GridView>): number[] {
  const own = (grids.get(1)?.weeks ?? []).filter((w) => w.own && w.week > 1).map((w) => w.week);
  return own.filter((w) => {
    const g = grids.get(w);
    return !g || row.days.some((day) => !g.cells.find((c) => c.day === day && c.period === row.period)?.lessons.some((l) => l.subjectId === row.subjectId));
  });
}

/** The line under From now on: "Week 3 and 4 have a timetable of their own; Business Studies goes into Period 4 there too.", or null. */
export function fillText(weeks: readonly number[], subjectName: string, period: number): string | null {
  if (weeks.length === 0) return null;
  return `${weeksText(weeks)} ${weeks.length === 1 ? "has a timetable of its" : "have a timetable of their"} own; ${subjectName} goes into Period ${period} there too.`;
}

/**
 * The line under **From now on**: the weeks of their own it fills too, and the subject's periods it would bring at a time the teacher is in another
 * class (it is refused then), or null.
 */
export function alwaysNoteOf(row: PeriodRow, grids: ReadonlyMap<number, GridView>, teacherId: string, teacherName: string, subjectName: string): string | null {
  const lines: string[] = [];
  const fill = fillText(ownWeeksToFill(row, grids), subjectName, row.period);
  if (fill) lines.push(fill);
  const all = rowFacts({ ...row, weeks: [...ALL_WEEKS], take: true, keepMain: false }, grids, teacherId);
  for (const { item, when } of byKey(all?.takeBusy ?? [], (b) => `${b.period}|${b.where}|${b.subjectName}`))
    lines.push(`It also gives ${teacherName} ${subjectName}'s period ${item.period} on ${whenText(when)}, but ${teacherName} is in ${item.where} (${item.subjectName}) then.`);
  return lines.length > 0 ? lines.join(" ") : null;
}
