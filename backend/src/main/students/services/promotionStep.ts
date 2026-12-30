import { Types } from "mongoose";
import type { IAcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { classAbove, needsStream } from "../classNumber";
import { Enrolment } from "../models/Enrolment";
import { PromotionBatch, type IPromotionBatch, type IPromotionEntry } from "../models/PromotionBatch";
import { Student } from "../models/Student";
import { NO_PLACE, atOf, chosenSection, dealOut, placeIn, sortEntries, suggestionFor, targetOf, targetsOf, type Targets } from "./promotionPlaces";
import { fullName } from "./shared";

/** A promotion list as the running year is now. */
export interface InStep {
  entries: IPromotionEntry[];
  /** Students who are not in the school any more. */
  gone: Set<string>;
  /** Of `entries`: those whose place was worked out again. */
  moved: IPromotionEntry[];
  /** Students admitted (or made active) since the list was made. */
  joined: IPromotionEntry[];
}

/**
 * The list as the running year is now (nothing is written), with the names the classes and sections have today. A student who changed
 * class or section since the list was made, whose section of the next year was deleted, or whose next class the school closed: what the
 * list said is kept and worked out again from where they are now. On an approved list nobody is asked again, so one whose next class is
 * not clear (a class to choose, or now in the last class) waits in their class (`pending`). Nobody has decided about those who `joined`
 * since, so they are not promoted by themselves: they are on an open list as `pending` (a February admission may be for the next session).
 */
export async function inStep(school: Types.ObjectId, batch: IPromotionBatch, targets: Targets): Promise<InStep> {
  const [enrolments, classes, sections] = await Promise.all([
    Enrolment.find({ tenantId: school, academicYearId: batch.academicYearId, status: "active" }).select("studentId classId sectionId").lean(),
    SchoolClass.find({ tenantId: school }).select("name").lean(),
    Section.find({ tenantId: school, academicYearId: batch.academicYearId }).select("name").lean(),
  ]);
  const here = new Map(enrolments.map((e) => [e.studentId.toString(), e]));
  const className = new Map(classes.map((c) => [c._id.toString(), c.name]));
  const sectionName = new Map(sections.map((s) => [s._id.toString(), s.name]));
  const nextName = new Map(targets.flatMap((t) => t.sections.map((s) => [s.id, s.name] as const)));
  const approved = batch.status === "approved";
  const gone = new Set<string>();
  const moved: IPromotionEntry[] = [];
  // Those given a section here: when none has the name of theirs, they are dealt one once everybody else of the list is counted.
  const fresh: IPromotionEntry[] = [];

  const entries = batch.entries.map((was): IPromotionEntry => {
    const e: IPromotionEntry = {
      ...was,
      fromClassName: className.get(was.fromClassId.toString()) ?? was.fromClassName,
      fromSectionName: sectionName.get(String(was.fromSectionId)) ?? was.fromSectionName ?? null,
      toClassName: className.get(String(was.toClassId)) ?? was.toClassName,
      toSectionName: nextName.get(String(was.toSectionId)) ?? was.toSectionName ?? null,
    };
    const again = (set: Partial<IPromotionEntry>, sectionKept = false) => {
      const entry = { ...e, ...set };
      moved.push(entry);
      if (!sectionKept) fresh.push(entry);
      return entry;
    };
    const now = here.get(e.studentId.toString());
    if (!now) {
      gone.add(e.studentId.toString());
      return e;
    }
    const from = {
      fromClassId: now.classId,
      fromClassName: className.get(now.classId.toString()) ?? e.fromClassName,
      fromSectionId: now.sectionId ?? null,
      fromSectionName: now.sectionId ? (sectionName.get(now.sectionId.toString()) ?? null) : null,
    };
    if (!now.classId.equals(e.fromClassId)) return again({ ...from, closedClass: null, ...afterClassChange(targets, e, from, approved) });

    const sameSection = String(now.sectionId ?? null) === String(e.fromSectionId ?? null);
    const stay = () => placeIn(targets, e.fromClassId.toString(), from.fromSectionName) ?? NO_PLACE;
    if (e.outcome === "promote") {
      // The class chosen for them was closed (or deleted) since: somebody has to look at it.
      const closedClass = e.toClassId && atOf(targets, e.toClassId) < 0 ? e.toClassName : null;
      if (closedClass && approved) return again({ ...from, closedClass, outcome: "pending", ...stay() });
      // No class yet, and there may be one clear answer by now (the school made the stream): it is suggested, as on a new list.
      if (closedClass || (!approved && (!e.toClassId || needsStream(e.toClassName ?? "")))) {
        return again({ ...from, ...(closedClass ? { closedClass } : {}), ...suggestionFor(targets, e.fromClassId.toString(), from.fromSectionName) });
      }
    }
    const next = targetOf(targets, e.toClassId);
    if (!next) return { ...e, ...from };
    const chosen = chosenSection(targets, e);
    if (sameSection) {
      // Their next class had no sections when it was chosen and has some by now, or theirs was deleted since: they get one.
      const settled = e.toSectionId ? nextName.has(e.toSectionId.toString()) : next.sections.length === 0;
      return settled ? e : again(placeIn(targets, next.classId, e.fromSectionName) ?? {});
    }
    // Another section of the class: the next year's section follows it, unless one was chosen for them.
    return again({ ...from, ...(placeIn(targets, next.classId, from.fromSectionName, chosen) ?? {}) }, !!chosen);
  });

  const listed = new Set(batch.entries.map((e) => e.studentId.toString()));
  const since = enrolments.filter((e) => !listed.has(e.studentId.toString()));
  const students = since.length === 0 ? [] : await Student.find({ tenantId: school, _id: { $in: since.map((e) => e.studentId) }, status: "active" }).select("firstName lastName admissionNumber").lean();
  const joined = students.flatMap((s): IPromotionEntry[] => {
    const at = here.get(s._id.toString())!;
    const name = className.get(at.classId.toString());
    if (!name) return [];
    const fromSectionName = at.sectionId ? (sectionName.get(at.sectionId.toString()) ?? null) : null;
    return [
      {
        studentId: s._id,
        name: fullName(s),
        admissionNumber: s.admissionNumber,
        fromEnrolmentId: at._id,
        fromClassId: at.classId,
        fromClassName: name,
        fromSectionId: at.sectionId ?? null,
        fromSectionName,
        outcome: "pending",
        ...(placeIn(targets, at.classId.toString(), fromSectionName) ?? NO_PLACE),
        newcomer: true,
      },
    ];
  });
  if (!approved) {
    entries.push(...joined);
    fresh.push(...joined);
  }
  dealOut(entries.filter((e) => !gone.has(e.studentId.toString())), targets, fresh);
  if (!approved && joined.length > 0) sortEntries(entries, targets);
  return { entries, gone, moved, joined };
}

/** What the list says for a student who is in another class (`from`) than when it was decided (`e`). */
function afterClassChange(targets: Targets, e: IPromotionEntry, from: Pick<IPromotionEntry, "fromClassId" | "fromSectionName">, approved: boolean): Partial<IPromotionEntry> {
  const classId = from.fromClassId.toString();
  const stay = placeIn(targets, classId, from.fromSectionName) ?? NO_PLACE;
  if (e.outcome === "retain" || e.outcome === "pending") return stay;
  // Leave was somebody's choice, unless it was only because they were in the last class.
  if (e.outcome === "leave" && !e.lastClass && !classAbove(targets, atOf(targets, e.fromClassId)).last) return {};
  const suggested = suggestionFor(targets, classId, from.fromSectionName);
  return approved && !suggested.toClassId ? { outcome: "pending", ...stay } : suggested;
}

/**
 * An approved list just before its year is switched on: students who changed class or section since the approval go on from where they
 * are now, their place in the next year included, and one whose place was never made (the server went down during the approval) gets it.
 * The places are written first, so a run that stops half way is done again.
 */
export async function followMoves(school: Types.ObjectId, batch: IPromotionBatch, to: Pick<IAcademicYear, "_id" | "startDate">): Promise<IPromotionEntry[]> {
  const { entries, moved, gone } = await inStep(school, batch, await targetsOf(school, to._id));
  const placed = new Set((await Enrolment.find({ tenantId: school, academicYearId: to._id, studentId: { $in: entries.map((e) => e.studentId) } }).select("studentId").lean()).map((e) => e.studentId.toString()));
  const missing = entries.filter((e) => e.outcome !== "leave" && e.toClassId && !gone.has(e.studentId.toString()) && !placed.has(e.studentId.toString()) && !moved.includes(e));
  for (const e of [...moved, ...missing]) {
    const place = { tenantId: school, academicYearId: to._id, studentId: e.studentId };
    if (e.outcome === "leave" || !e.toClassId) await Enrolment.deleteOne({ ...place, promotionBatchId: batch._id });
    else {
      await Enrolment.updateOne(
        place,
        { $set: { classId: e.toClassId, sectionId: e.toSectionId ?? null }, $setOnInsert: { rollNumber: null, status: "active", promotionBatchId: batch._id, enrolledAt: to.startDate } },
        { upsert: true }
      );
    }
  }
  await PromotionBatch.updateOne({ _id: batch._id, tenantId: school, status: "approved" }, { $set: { entries }, $inc: { __v: 1 } });
  return entries;
}
