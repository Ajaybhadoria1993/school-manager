import type { GridCell } from "../types";
import { choiceOf, halfOf, type GridModel } from "./timetable";

/**
 * A Mother teacher week (a Pre-Primary class, 2026-12-03) read and written a day at a time: a day is one subject, or one before the lunch
 * and another after it. The week stays the same cells as any other timetable.
 */
export interface DayPlanRow {
  day: number;
  /** The subject of the day (before the lunch when there are two); "" when none. */
  first: string;
  /** Another subject after the lunch; "" when the day is one thing. */
  second: string;
  /** The periods hold more than this can say (made period by period): picking a subject replaces them. */
  mixed: boolean;
}

/** The periods of a day, in the two halves the lunch makes (the second is empty for a day that cannot be halved). */
function halves(model: GridModel, day: number): [number[], number[]] {
  const all = (model.days.find((d) => d.day === day)?.slots ?? []).flatMap((s) => (s.period === null ? [] : [s.period]));
  const before = all.length > 0 ? halfOf(model, day, all[0]) : [];
  return [before, all.filter((p) => !before.includes(p))];
}

export function dayPlanOf(model: GridModel, cells: readonly GridCell[], day: number): DayPlanRow {
  const subjectsIn = (periods: number[]) => [...new Set(periods.map((p) => cells.find((c) => c.day === day && c.period === p)?.lessons[0]?.subjectId ?? ""))];
  const [before, after] = halves(model, day);
  const a = subjectsIn(before);
  const b = after.length > 0 ? subjectsIn(after) : a;
  if (a.length > 1 || b.length > 1) return { day, first: "", second: "", mixed: true };
  const first = a[0] ?? "";
  const second = b[0] ?? "";
  // A half left empty beside a filled one was made period by period.
  if (first !== second && (!first || !second)) return { day, first: "", second: "", mixed: true };
  return { day, first, second: second === first ? "" : second, mixed: false };
}

/** The day as chosen, in place of what it had: every period taken by the mother teacher; no first subject leaves the day empty. */
export function setDayPlan(model: GridModel, cells: readonly GridCell[], day: number, first: string, second: string, mother: string): GridCell[] {
  const next = cells.filter((c) => c.day !== day);
  if (first) {
    const [before, after] = halves(model, day);
    const fill = (periods: number[], subjectId: string) => {
      const lessons = choiceOf(model, subjectId).map((m) => ({ subjectId: m.subjectId, teacherId: mother, room: null }));
      for (const period of periods) next.push({ day, period, lessons: lessons.length > 0 ? lessons : [{ subjectId, teacherId: mother, room: null }] });
    };
    fill(before, first);
    fill(after, second || first);
  }
  return next.sort((a, b) => a.day - b.day || a.period - b.period);
}

/** Every lesson of the week given to the mother teacher (what a Mother teacher week means). */
export const allToMother = (cells: readonly GridCell[], mother: string): GridCell[] => cells.map((c) => ({ ...c, lessons: c.lessons.map((l) => ({ ...l, teacherId: mother })) }));
