import type { PendingResult, Promotion, PromotionEntry, PromotionTarget } from "../types";
import { plural, sectionedName } from "./academics";
import { classNumber, streamOf } from "./classNumber";

/**
 * The classes (or sections) of the next year that would have more students than seats, with the seats they get: seats never stop a
 * promotion, they grow to the students when the year starts. One whose seats are not set is left alone. Read from the list as saved.
 */
export function seatsToGrow({ entries, targets }: Pick<Promotion, "entries" | "targets">): { name: string; from: number; to: number }[] {
  const coming = new Map<string, number>();
  for (const e of entries) {
    if (e.outcome === "leave" || !e.to) continue;
    const id = e.to.sectionId ?? e.to.classId;
    coming.set(id, (coming.get(id) ?? 0) + 1);
  }
  return targets.flatMap((t) => {
    const places = t.sections.length > 0 ? t.sections.map((s) => ({ id: s.id, name: sectionedName(t.className, s.name, t.sections.length), seats: s.capacity })) : [{ id: t.classId, name: t.className, seats: t.capacity ?? null }];
    return places.flatMap((p) => {
      const students = coming.get(p.id) ?? 0;
      return p.seats !== null && students > p.seats ? [{ name: p.name, from: p.seats, to: students }] : [];
    });
  });
}

/** What is unusual about going from one class to another: it is the same class, a lower one, or one past others (`skipped`, their names). */
export interface OddMove {
  why: "same" | "lower" | "skips";
  skipped: string[];
}

/**
 * A move that is asked about when a whole class makes it, and stays marked on the student (2026-12-29). By how high the classes stand
 * (`rank`, from the server); a class with a name of its own is neither above nor below. Only classes the school has can be skipped.
 */
export function oddMove(targets: PromotionTarget[], fromId: string, toId: string): OddMove | null {
  if (!toId) return null;
  if (fromId === toId) return { why: "same", skipped: [] };
  const rankOf = (id: string) => targets.find((t) => t.classId === id)?.rank ?? null;
  const [from, to] = [rankOf(fromId), rankOf(toId)];
  if (from === null || to === null) return null;
  if (to < from) return { why: "lower", skipped: [] };
  const between = targets.filter((t) => t.rank != null && t.rank > from && t.rank < to);
  // Class 11 Science and Class 11 Commerce are one class left out.
  const skipped = [...new Set(between.map((t) => (streamOf(t.className) ? `Class ${classNumber(t.className)}` : t.className)))];
  return skipped.length > 0 ? { why: "skips", skipped } : null;
}

/** The odd moves of a list as it is saved, a line for each class and where it goes: said once more before the students are promoted. */
export function oddMoves({ entries, targets }: Pick<Promotion, "entries" | "targets">): { key: string; why: OddMove["why"]; text: string }[] {
  const groups = new Map<string, { from: string; to: string; odd: OddMove; count: number }>();
  for (const e of entries) {
    const odd = e.outcome === "promote" && e.to ? oddMove(targets, e.from.classId, e.to.classId) : null;
    if (!odd || !e.to) continue;
    const key = `${e.from.classId}:${e.to.classId}`;
    const group = groups.get(key) ?? { from: e.from.className, to: e.to.className, odd, count: 0 };
    groups.set(key, { ...group, count: group.count + 1 });
  }
  return [...groups.entries()].map(([key, { from, to, odd, count }]) => {
    const who = `${plural(count, "student")} of ${from}`;
    const one = count === 1;
    if (odd.why === "lower") return { key, why: odd.why, text: `${who} ${one ? "goes" : "go"} down to ${to}.` };
    if (odd.why === "same") return { key, why: odd.why, text: `${who} ${one ? "is" : "are"} marked Promote, but ${one ? "stays" : "stay"} in ${to}.` };
    return { key, why: odd.why, text: `${who} ${one ? "goes" : "go"} to ${to} and ${one ? "skips" : "skip"} ${odd.skipped.join(", ")}.` };
  });
}

/**
 * After the year has started: what "Promote the whole school" does with those who wait. `going`: the classes whose next class is clear,
 * the highest first, so that a class is emptied before the one below it comes in. `waiting`: the ones somebody has to decide about.
 */
export function wholeSchool(items: PendingResult[]) {
  const classes = new Map<string, PendingResult[]>();
  for (const item of items) classes.set(item.classId, [...(classes.get(item.classId) ?? []), item]);
  const going: { classId: string; className: string; toId: string; toName: string; choice: boolean; count: number }[] = [];
  const waiting: { classId: string; className: string; count: number; why: string }[] = [];
  const seen = new Set<string>();
  const add = (classId: string) => {
    const mine = classes.get(classId);
    if (!mine || seen.has(classId)) return;
    seen.add(classId);
    const { className, nextClassId, nextClassName, choices = [], blocked } = mine[0];
    const count = mine.length;
    if (blocked) waiting.push({ classId, className, count, why: blocked });
    else if (nextClassId) {
      add(nextClassId);
      going.push({ classId, className, toId: nextClassId, toName: nextClassName ?? "", choice: choices.length > 0, count });
    } else if (choices.length > 0) waiting.push({ classId, className, count, why: `choose the class they move to (${choices.map((c) => c.className).join(", ")}).` });
    else waiting.push({ classId, className, count, why: `it is the last class. Press All of ${className} passed.` });
  };
  for (const classId of classes.keys()) add(classId);
  return { going, waiting };
}

/** A student of a stream who goes on in another one ("Class 11 Commerce" to "Class 12 Maths"). */
export function changesStream(entry: Pick<PromotionEntry, "from">, toClassName: string): boolean {
  const [from, to] = [streamOf(entry.from.className), streamOf(toClassName)];
  return !!from && !!to && from.toLowerCase() !== to.toLowerCase();
}

/**
 * Classes whose students are marked Leave because theirs was the last class when the list was made, though the school has a class above it
 * now. `nextId` / `nextName`: that class, null when the school has to choose one of several.
 */
export function mayGoOn({ entries, targets }: Pick<Promotion, "entries" | "targets">): { classId: string; className: string; nextId: string | null; nextName: string | null; entries: PromotionEntry[] }[] {
  const byClass = new Map<string, PromotionEntry[]>();
  for (const e of entries) if (e.couldGoOn) byClass.set(e.from.classId, [...(byClass.get(e.from.classId) ?? []), e]);
  return [...byClass.entries()].map(([classId, mine]) => {
    const nextId = targets.find((t) => t.classId === classId)?.nextId ?? null;
    return { classId, className: mine[0].from.className, nextId, nextName: targets.find((t) => t.classId === nextId)?.className ?? null, entries: mine };
  });
}
