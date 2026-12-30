import type { ClassChoice, PendingResult, Promotion, PromotionEntry, PromotionOutcome, PromotionTarget } from "../types";
import { keyOf, plural, sectionedName } from "./academics";
import { classNumber, needsStream, streamOf } from "./classNumber";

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

/** A class of the next year with who will be in it, as the list is saved: the ones who come up, and the ones who stay (or wait) in it. */
export interface NextClass {
  target: PromotionTarget;
  students: number;
  up: number;
  /** Where they sit: the class's sections, or the class itself when it has none. */
  places: { id: string; name: string | null; students: number; seats: number | null; added: boolean }[];
}

/** Every class of the next year, in teaching order. Class 11 or 12 as a whole (taught in streams) is left out while nobody is in it. */
export function nextClasses({ entries, targets }: Pick<Promotion, "entries" | "targets">): NextClass[] {
  const inPlace = new Map<string, number>();
  const inClass = new Map<string, { students: number; up: number }>();
  for (const e of entries) {
    if (e.outcome === "leave" || !e.to) continue;
    const id = e.to.sectionId ?? e.to.classId;
    inPlace.set(id, (inPlace.get(id) ?? 0) + 1);
    const now = inClass.get(e.to.classId) ?? { students: 0, up: 0 };
    inClass.set(e.to.classId, { students: now.students + 1, up: now.up + (e.outcome === "promote" ? 1 : 0) });
  }
  return targets.flatMap((target) => {
    const count = inClass.get(target.classId) ?? { students: 0, up: 0 };
    if (count.students === 0 && needsStream(target.className)) return [];
    const places =
      target.sections.length > 0
        ? target.sections.map((s) => ({ id: s.id, name: s.name, students: inPlace.get(s.id) ?? 0, seats: s.capacity, added: !!s.added }))
        : [{ id: target.classId, name: null, students: inPlace.get(target.classId) ?? 0, seats: target.capacity ?? null, added: false }];
    return [{ target, ...count, places }];
  });
}

/**
 * The section of a class a student is put in when nobody chooses one: the one with the name of theirs, else the one with the fewest
 * students. "" for a class without sections. The server puts them in the same one.
 */
export function usualSection({ entries, targets }: Pick<Promotion, "entries" | "targets">, entry: Pick<PromotionEntry, "from">, classId: string): string {
  const next = nextClasses({ entries, targets }).find((c) => c.target.classId === classId);
  if (!next || next.target.sections.length === 0) return "";
  const own = next.places.find((p) => entry.from.sectionName !== null && p.name !== null && keyOf(p.name) === keyOf(entry.from.sectionName));
  return (own ?? next.places.reduce((least, p) => (p.students < least.students ? p : least))).id;
}

/** "Nobody is held back up to Class 5": whether a class is one of those, by how high it stands. Nobody's class is when none is named. */
export function noStayIn(targets: PromotionTarget[], upToId: string | null | undefined): (classId: string) => boolean {
  const rankOf = (id: string) => targets.find((t) => t.classId === id)?.rank ?? null;
  const top = upToId ? rankOf(upToId) : null;
  return (classId) => {
    const rank = rankOf(classId);
    return top !== null && rank !== null && rank <= top;
  };
}

/** The classes "Nobody is held back up to" can be set to: those that stand above or below others, and are not a stream. */
export const noStayChoices = (targets: PromotionTarget[]): ClassChoice[] =>
  targets.filter((t) => t.rank != null && !streamOf(t.className) && !needsStream(t.className)).map(({ classId, className }) => ({ classId, className }));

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
    const who = `${plural(count, "student")} from ${from}`;
    const one = count === 1;
    if (odd.why === "lower") return { key, why: odd.why, text: `${who} will move down to ${to}.` };
    if (odd.why === "same") return { key, why: odd.why, text: `${who} ${one ? "is" : "are"} marked Promote but will stay in ${to}.` };
    return { key, why: odd.why, text: `${who} will go to ${to} and skip ${odd.skipped.join(", ")}.` };
  });
}

/** Why one who waits does not go up with the whole class; null for one who does. */
export function heldWords(item: Pick<PendingResult, "held" | "failed" | "percent">): string | null {
  if (item.held === "failed") return (item.failed ?? []).length > 0 ? `Failed in ${item.failed!.join(", ")}` : item.percent == null ? "Failed" : `Failed (${item.percent}%)`;
  if (item.held === "stay") return "Marked Stay on the list";
  return item.held === "leave" ? "Marked Leave on the list" : null;
}

/** The students of one class who wait, once the year has started, with what one press on the class does with them. */
export interface WaitingClass {
  classId: string;
  className: string;
  items: PendingResult[];
  /** Who goes up when the class is promoted; the others are held back (`heldWords`). */
  going: PendingResult[];
  held: PendingResult[];
  /** Of `going`: those who go where the class usually goes, not to a class of their own chosen on the list. */
  usual: PendingResult[];
  nextId: string;
  nextName: string;
  choices: ClassChoice[];
  blocked: string | null;
  /** Nothing above it: who passed leaves the school. */
  last: boolean;
}

/** Who waits, class by class as on the list. What a class does is read from one who goes its usual way (a class chosen for one student is only theirs). */
export function waitingClasses(items: PendingResult[]): WaitingClass[] {
  const classes = new Map<string, PendingResult[]>();
  for (const item of items) classes.set(item.classId, [...(classes.get(item.classId) ?? []), item]);
  return [...classes.entries()].map(([classId, mine]) => {
    const lead = mine.find((x) => !x.planned) ?? mine[0];
    const going = mine.filter((x) => !x.held);
    const choices = lead.choices ?? [];
    const blocked = lead.blocked ?? null;
    return {
      classId,
      className: lead.className,
      items: mine,
      going,
      held: mine.filter((x) => x.held),
      usual: going.filter((x) => !x.planned),
      nextId: lead.nextClassId ?? "",
      nextName: lead.nextClassName ?? "",
      choices,
      blocked,
      last: !lead.nextClassName && choices.length === 0 && !blocked,
    };
  });
}

/** "Class 6", or "Class 11 Science (12), Class 11 Commerce (8)": where some students go, each to the class said for them. */
export function whereTo(students: { to: string }[]): string {
  const counts = new Map<string, number>();
  for (const { to } of students) counts.set(to, (counts.get(to) ?? 0) + 1);
  return counts.size === 1 ? [...counts.keys()][0] : [...counts].map(([name, n]) => `${name} (${n})`).join(", ");
}

/**
 * After the year has started: what "Promote the whole school" does with those who wait. `going`: the classes whose next class is clear,
 * the highest first, so that a class is emptied before the one below it comes in. `waiting`: the ones somebody has to decide about, and
 * `held`: the students of the classes that go who are held back.
 */
export function wholeSchool(items: PendingResult[]) {
  const classes = new Map(waitingClasses(items).map((c) => [c.classId, c]));
  const going: { classId: string; className: string; toId: string; toName: string; choice: boolean; count: number; ids: string[] }[] = [];
  const waiting: { classId: string; className: string; count: number; why: string }[] = [];
  const held: PendingResult[] = [];
  const seen = new Set<string>();
  const add = (classId: string) => {
    const c = classes.get(classId);
    if (!c || seen.has(classId)) return;
    seen.add(classId);
    const { className, choices, blocked } = c;
    const wait = (why: string, count = c.items.length) => waiting.push({ classId, className, count, why });
    if (c.last) return void wait(`it's the last class. Press All of ${className} passed for them.`);
    if (c.going.length === 0) return void wait("they failed or were marked Stay or Leave. Decide about them one by one.");
    if (c.usual.length > 0 && blocked) return void wait(blocked);
    if (c.usual.length > 0 && !c.nextId) return void wait(`choose which class they move to (${choices.map((x) => x.className).join(", ")}).`);
    for (const id of new Set(c.going.map((x) => x.nextClassId ?? ""))) add(id);
    going.push({
      classId,
      className,
      toId: c.usual.length > 0 ? c.nextId : (c.going[0].nextClassId ?? ""),
      toName: whereTo(c.going.map((x) => ({ to: x.nextClassName ?? "" }))),
      choice: c.usual.length > 0 && choices.length > 0,
      count: c.going.length,
      ids: c.going.map((x) => x.studentId),
    });
    held.push(...c.held);
  };
  for (const classId of classes.keys()) add(classId);
  return { going, waiting, held };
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

/** A list as it is on the screen: what each student's line says, with the changes that are not saved yet. */
export interface ListNow {
  outcomeOf: (e: PromotionEntry) => PromotionOutcome;
  classOf: (e: PromotionEntry) => string;
  isChanged: (e: PromotionEntry) => boolean;
}

/** The list as it was last saved. */
export const AS_SAVED: ListNow = { outcomeOf: (e) => e.outcome, classOf: (e) => (e.to && !needsStream(e.to.className) ? e.to.classId : ""), isChanged: () => false };

/**
 * What a list asks somebody to look at before it goes on: who goes on without a class (`blocked`: why there is none to choose), who joined
 * and is not decided yet, whose class was closed, who leaves though there is a class above theirs now, and who goes to a class that is
 * not the next one. `ids`: all of them together.
 */
export function toLookAt({ entries, targets }: Pick<Promotion, "entries" | "targets">, now: ListNow) {
  const targetOf = new Map(targets.map((t) => [t.classId, t]));
  const from = (e: PromotionEntry) => targetOf.get(e.from.classId);
  // Where the next class is not clear, the school says which one.
  const needing = entries.filter((e) => now.outcomeOf(e) === "promote" && !now.classOf(e) && from(e)?.nextId === null && !from(e)?.last);
  const asSaved = entries.filter((e) => !now.isChanged(e));
  const undecided = asSaved.filter((e) => e.newcomer && e.outcome === "pending");
  const closed = asSaved.filter((e) => e.closedClass);
  const above = mayGoOn({ entries: asSaved.filter((e) => e.outcome === "leave"), targets });
  const odd = entries.filter((e) => now.outcomeOf(e) === "promote" && oddMove(targets, e.from.classId, now.classOf(e)));
  return {
    needing,
    blocked: [...new Set(needing.flatMap((e) => from(e)?.blocked ?? []))],
    undecided,
    closed,
    above,
    ids: new Set([...needing, ...undecided, ...closed, ...above.flatMap((g) => g.entries), ...odd].map((e) => e.studentId)),
  };
}
