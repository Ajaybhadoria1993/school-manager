import type { Promotion, PromotionEntry, PromotionTarget } from "../types";
import { sectionedName } from "./academics";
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

/**
 * Sending a class to itself or to a class below it is asked about first. Classes 1 to 12 are compared by their number, the ones before
 * Class 1 by their place on the list; a class with a name of its own is neither above nor below.
 */
export function notUp(targets: PromotionTarget[], fromId: string, toId: string): "same" | "lower" | null {
  if (fromId === toId) return "same";
  const firstNumbered = targets.findIndex((t) => classNumber(t.className) !== null);
  const rank = (id: string) => {
    const at = targets.findIndex((t) => t.classId === id);
    if (at < 0) return null;
    return classNumber(targets[at].className) ?? (at < firstNumbered ? at - firstNumbered : null);
  };
  const [from, to] = [rank(fromId), rank(toId)];
  return from !== null && to !== null && to < from ? "lower" : null;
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
