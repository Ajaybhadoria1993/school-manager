import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import type { IAcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { NOT_INACTIVE } from "../../academics/models/status";
import type { ShareBy } from "../constants";
import { classAbove, classRanks, needsStream } from "../classNumber";
import type { IPromotionEntry } from "../models/PromotionBatch";

/** The classes of the next year with the sections it has, in teaching order: where a student of the list can be put. */
export interface PromotionTarget {
  classId: string;
  className: string;
  /** The class's own seats (they count when it has no sections); null when not set. */
  capacity: number | null;
  /** `added`: made for the next year only, the running year has no such section. */
  sections: { id: string; name: string; capacity: number | null; added: boolean }[];
}

export type ClassChoice = { classId: string; className: string };
export type Targets = (PromotionTarget & { order: number; nameKeys: Map<string, string> })[];
type Id = { toString(): string };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
const keyOf = (name: string | null | undefined) => (name ?? "").trim().toLowerCase();

/** No class (yet): the student leaves, or the school has still to choose one. */
export const NO_PLACE = { toClassId: null, toClassName: null, toSectionId: null, toSectionName: null };
type Place = Pick<IPromotionEntry, keyof typeof NO_PLACE> & { toClassId: Types.ObjectId };

export const atOf = (targets: Targets, classId: Id) => targets.findIndex((t) => t.classId === classId.toString());
export const targetOf = (targets: Targets, classId: Id | null | undefined) => (classId ? targets[atOf(targets, classId)] : undefined);
export const choiceOf = (t: PromotionTarget): ClassChoice => ({ classId: t.classId, className: t.className });
export const blockedBy = (className: string | undefined) =>
  className ? `${className} is taught in streams, but your school doesn't have any yet. Add them in Classes & Sections, for example ${className} Science.` : null;

/** The classes of the school in teaching order, each with the sections it has in that year. */
export async function targetsOf(school: Types.ObjectId, yearId: Types.ObjectId): Promise<Targets> {
  const [classes, sections] = await Promise.all([
    // A class a school made inactive is not a place to promote anyone into.
    SchoolClass.find({ tenantId: school, ...NOT_INACTIVE }).sort({ order: 1, _id: 1 }).select("name order capacity").lean(),
    Section.find({ tenantId: school, academicYearId: yearId }).select("classId name nameKey capacity onlyNext").lean(),
  ]);
  return classes.map((c) => {
    const mine = sections.filter((s) => s.classId.equals(c._id)).sort(byName);
    return {
      classId: c._id.toString(),
      className: c.name,
      capacity: c.capacity ?? null,
      order: c.order,
      sections: mine.map((s) => ({ id: s._id.toString(), name: s.name, capacity: s.capacity ?? null, added: !!s.onlyNext })),
      nameKeys: new Map(mine.map((s) => [s.nameKey, s._id.toString()])),
    };
  });
}

/**
 * How many students go to each section. One whose own section has no namesake in the class they go to (5-C, when Class 6 has only A and B)
 * is put in the section with the fewest, so they are shared out and not all put in the first one.
 */
export class Shares {
  private readonly counts = new Map<string, number>();

  constructor(entries: readonly Pick<IPromotionEntry, "outcome" | "toSectionId">[] = []) {
    for (const e of entries) if (e.outcome !== "leave" && e.toSectionId) this.put(e.toSectionId);
  }

  put(sectionId: Id, students = 1): void {
    this.counts.set(sectionId.toString(), this.of(sectionId) + students);
  }

  of(sectionId: Id): number {
    return this.counts.get(sectionId.toString()) ?? 0;
  }

  /** The section with the fewest; of several, the first by name. Null for a class without sections. */
  emptiest(target: { sections: readonly { id: string }[] }): string | null {
    let best: string | null = null;
    for (const s of target.sections) if (best === null || this.of(s.id) < this.of(best)) best = s.id;
    return best;
  }
}

/**
 * A class of the next year for a student, with its section: the one asked for, else the one with the same name as the section they come
 * from, else the emptiest (`shares`; the first when nobody is counted). Null when the class or the section asked for is not there.
 */
export function placeIn(targets: Targets, classId: string, fromSectionName: string | null, sectionId?: string | null, shares: Shares = new Shares()): Place | null {
  const target = targets.find((t) => t.classId === classId);
  if (!target) return null;
  const wanted = sectionId ?? target.nameKeys.get(keyOf(fromSectionName)) ?? shares.emptiest(target);
  const section = wanted ? target.sections.find((s) => s.id === wanted) : undefined;
  if (wanted && !section) return null;
  return { toClassId: new Types.ObjectId(target.classId), toClassName: target.className, toSectionId: section ? new Types.ObjectId(section.id) : null, toSectionName: section?.name ?? null };
}

/**
 * The section of the class they go to that somebody chose for them (or they were dealt), when the class still has it: it stays theirs when
 * they change section this year. Undefined when it is only the one with the name of theirs, which follows them.
 */
export function chosenSection(targets: Targets, e: Pick<IPromotionEntry, "toClassId" | "toSectionId" | "fromSectionName">): string | undefined {
  const target = targetOf(targets, e.toClassId);
  const section = e.toSectionId ? target?.sections.find((s) => s.id === e.toSectionId!.toString()) : undefined;
  return section && target!.nameKeys.get(keyOf(e.fromSectionName)) !== section.id ? section.id : undefined;
}

/** What a new list says for a student of a class: the next class, no class yet when the school has to choose it, or leave from the last class. */
export function suggestionFor(targets: Targets, classId: string, sectionName: string | null): Pick<IPromotionEntry, "outcome" | "lastClass" | keyof typeof NO_PLACE> {
  const { next, last } = classAbove(targets, atOf(targets, classId));
  if (last) return { outcome: "leave", lastClass: true, ...NO_PLACE };
  return { outcome: "promote", lastClass: false, ...((next && placeIn(targets, next.classId, sectionName)) ?? NO_PLACE) };
}

/**
 * Of `fresh` (students just given a class), those whose own section has no namesake there are dealt to its sections, the emptiest first,
 * once everybody else of the list is counted.
 */
export function dealOut(entries: IPromotionEntry[], targets: Targets, fresh: Iterable<IPromotionEntry> = entries): void {
  const strays = new Set([...fresh].filter((e) => e.outcome !== "leave" && e.toSectionId && !targetOf(targets, e.toClassId)?.nameKeys.has(keyOf(e.fromSectionName))));
  if (strays.size === 0) return;
  const shares = new Shares(entries.filter((e) => !strays.has(e)));
  for (const e of strays) {
    Object.assign(e, placeIn(targets, e.toClassId!.toString(), e.fromSectionName, undefined, shares));
    shares.put(e.toSectionId!);
  }
}

/**
 * Puts the students who go up to a class in its sections: the section they come from by name (`same`), as many in each (`equal`: whoever
 * can keeps the section they have), or by their result, the best in the first section and those without one last (`marks`). Who stays in
 * the class keeps their section, and is counted. Answers how many changed section.
 */
export function shareSections(entries: IPromotionEntry[], targets: Targets, classId: string, by: ShareBy): number {
  const target = targetOf(targets, classId)!;
  const coming = entries.filter((e) => e.outcome === "promote" && e.toClassId?.toString() === classId);
  const before = new Map(coming.map((e) => [e, String(e.toSectionId)]));
  const put = (e: IPromotionEntry, sectionId?: string) => Object.assign(e, placeIn(targets, classId, e.fromSectionName, sectionId));

  if (by === "same") {
    coming.forEach((e) => put(e));
    dealOut(entries, targets, coming);
  } else {
    // How many each section takes, so that with those who stay in the class they end as even as they can.
    const up = new Set(coming);
    const shares = new Shares(entries.filter((e) => !up.has(e)));
    const room = new Map(target.sections.map((s) => [s.id, 0]));
    for (let i = 0; i < coming.length; i += 1) {
      const id = shares.emptiest(target)!;
      shares.put(id);
      room.set(id, room.get(id)! + 1);
    }
    const take = (id: string) => room.set(id, room.get(id)! - 1);
    if (by === "marks") {
      const best = [...coming].sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || a.name.localeCompare(b.name));
      for (const e of best) {
        const id = target.sections.find((s) => room.get(s.id)! > 0)!.id;
        take(id);
        put(e, id);
      }
    } else {
      const over = coming.filter((e) => {
        const own = e.toSectionId?.toString() ?? "";
        if ((room.get(own) ?? 0) === 0) return true;
        take(own);
        return false;
      });
      for (const e of over) {
        const id = [...room].reduce((most, r) => (r[1] > most[1] ? r : most))[0];
        take(id);
        put(e, id);
      }
    }
  }
  return coming.filter((e) => String(e.toSectionId) !== before.get(e)).length;
}

/** "Nobody is held back up to Class 5": whether a class is one of those, by how high it stands. Nobody's class is when none is named. */
export function noStayIn(targets: Targets, upToId: Id | null | undefined): (classId: Id) => boolean {
  const ranks = classRanks(targets);
  const rankOf = (id: Id) => ranks[atOf(targets, id)] ?? null;
  const top = upToId ? rankOf(upToId) : null;
  return (classId) => {
    const rank = rankOf(classId);
    return top !== null && rank !== null && rank <= top;
  };
}

/** In teaching order, then by section and name. */
export function sortEntries(entries: IPromotionEntry[], targets: Targets): void {
  const order = new Map(targets.map((t) => [t.classId, t.order]));
  entries.sort(
    (a, b) =>
      (order.get(a.fromClassId.toString()) ?? 0) - (order.get(b.fromClassId.toString()) ?? 0) ||
      (a.fromSectionName ?? "").localeCompare(b.fromSectionName ?? "", undefined, { numeric: true }) ||
      a.name.localeCompare(b.name)
  );
}

/** Every student of the list who goes on must have a class (and a section, when the class has them). */
export function assertComplete(entries: IPromotionEntry[], targets: Targets, to: Pick<IAcademicYear, "name">): void {
  const incomplete = entries.filter(
    (e) =>
      e.outcome !== "leave" &&
      // Class 11 or 12 as a whole is no answer for one who goes on.
      ((e.outcome === "promote" && needsStream(e.toClassName ?? "")) || !placeIn(targets, e.toClassId?.toString() ?? "", e.fromSectionName, e.toSectionId?.toString() ?? null))
  );
  if (incomplete.length === 0) return;
  const names = incomplete.slice(0, 5).map((e) => e.name).join(", ");
  const count = incomplete.length === 1 ? "1 student doesn't" : `${incomplete.length} students don't`;
  const why = incomplete.map((e) => blockedBy(classAbove(targets, atOf(targets, e.fromClassId)).withoutStreams)).find((w) => w);
  throw ApiError.badRequest(`${count} have a class or section in ${to.name} yet: ${names}.${why ? ` ${why}` : ""}`, "PROMOTION_INCOMPLETE", [{ path: "entries", message: `Choose a class and section for ${names}` }]);
}
