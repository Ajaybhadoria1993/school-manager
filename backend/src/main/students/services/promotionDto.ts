import { Types } from "mongoose";
import type { AcademicYearStatus, IAcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { sectionCounts, sectionedName } from "../../academics/sectionName";
import { Exam } from "../../exams/models/Exam";
import { LIVE } from "../../exams/services/live";
import { classAbove, classRanks } from "../classNumber";
import { DEFAULT_PASS_PERCENT, type PromotionOutcome, type PromotionStatus } from "../constants";
import { Enrolment, type IEnrolment } from "../models/Enrolment";
import type { IPromotionBatch, IPromotionEntry } from "../models/PromotionBatch";
import { atOf, blockedBy, choiceOf, targetOf, targetsOf, type ClassChoice, type PromotionTarget, type Targets } from "./promotionPlaces";
import { inStep } from "./promotionStep";

/** A class of the list, with where its students go when they pass (`classAbove`). */
export interface PromotionTargetDto extends PromotionTarget {
  /** The class suggested; null when the school has to choose it, or there is none. */
  nextId: string | null;
  /** The classes to choose from: another stream than the one suggested, or, with none suggested, one of them must be chosen. */
  choices: ClassChoice[];
  /** How high the class stands (`classRanks`), to point out a student sent to a lower class or past one; null: neither above nor below. */
  rank: number | null;
  /** Nothing above it: who passes leaves. */
  last: boolean;
  /** Why nobody can go on from here yet (Class 11 has no streams); null when they can. */
  blocked: string | null;
  /** The names of this year's sections that were taken off the next year. */
  removed: string[];
}

export interface PromotionEntryDto {
  studentId: string;
  name: string;
  admissionNumber: string;
  from: { classId: string; className: string; sectionId: string | null; sectionName: string | null; sectionCount: number };
  outcome: PromotionOutcome;
  to: { classId: string; className: string; sectionId: string | null; sectionName: string | null; sectionCount: number } | null;
  /** Null while there is no result of theirs. */
  result: { percent: number | null; failed: string[]; incomplete: boolean; from: "exam" | "manual" } | null;
  /** On a list that is done: what happened to them after the year started ("Promoted to Class 6A", "Not promoted yet"); null when nothing did. */
  later: string | null;
  /** Joined after the list was made, and nobody has said yet what happens to them. */
  newcomer: boolean;
  /** Marked Leave because theirs was the last class, and the school has a class above it now. */
  couldGoOn: boolean;
  /** The class chosen for them that was closed since; null when there is none, or somebody has decided about them again. */
  closedClass: string | null;
}

type Person = { name: string; role: string };
type Year = Pick<IAcademicYear, "_id" | "name" | "status">;

export interface PromotionDto {
  id: string;
  /** Goes up with every change: sent back with Send for approval and Approve, so that only the list that was on the screen is sent or approved. */
  version: number;
  status: PromotionStatus;
  fromYear: { id: string; name: string };
  toYear: { id: string; name: string };
  summary: { total: number; promote: number; retain: number; pending: number; leave: number };
  /** The running year's exams, to read results from; the one last read; and the percent a subject needs. */
  exams: { id: string; name: string }[];
  resultExam: { id: string; name: string } | null;
  passPercent: number;
  /** Up to this class nobody is made to stay by a result; null when the pass percent counts in every class. */
  noStayUpTo: ClassChoice | null;
  createdBy: Person;
  createdAt: string;
  submitted: { by: Person; at: string } | null;
  decision: { outcome: "approved" | "rejected"; by: Person; at: string; note: string | null } | null;
  appliedAt: string | null;
  entries: PromotionEntryDto[];
  /** Joined the school after the list was approved: not on it, so they stay in their class until somebody promotes them. */
  joined: { studentId: string; name: string; className: string }[];
  /** Said when the list was approved with students who leave owing fees. */
  dues: { students: number; reason: string; by: string } | null;
  targets: PromotionTargetDto[];
}

const person = (p: Person): Person => ({ name: p.name, role: p.role });
export const noStayDto = (targets: Targets, by: Pick<IPromotionBatch, "noStayUpTo">): ClassChoice | null => {
  const top = targetOf(targets, by.noStayUpTo);
  return top ? choiceOf(top) : null;
};

/** The exams of a year that results can be read from, the latest first. */
export async function examsOf(school: Types.ObjectId, yearId: Types.ObjectId): Promise<{ id: string; name: string }[]> {
  const exams = await Exam.find({ ...LIVE, tenantId: school, academicYearId: yearId }).sort({ startDate: -1, _id: -1 }).select("name").lean();
  return exams.map((e) => ({ id: e._id.toString(), name: e.name }));
}

/** What became of a student of a list that is done, after the year started (`place`: where they are, or were, in that year). */
function laterOf(e: IPromotionEntry, place: Pick<IEnrolment, "classId" | "sectionId" | "status"> | undefined, nameOf: (p: Pick<IEnrolment, "classId" | "sectionId">) => string, yearOver: boolean): string | null {
  const waited = e.resolution === "waiting" || (e.outcome === "pending" && !e.resolution);
  const elsewhere = !!place && !place.classId.equals(e.fromClassId);
  if (waited) {
    if (elsewhere) return `Moved to ${nameOf(place)}`;
    if (place?.status === "inactive") return "Left the school";
    return yearOver ? `Stayed in ${e.fromClassName}` : "Not promoted yet";
  }
  if (e.resolution === "failed") return elsewhere ? `Moved to ${nameOf(place)}` : `Stays in ${e.fromClassName}`;
  if (e.resolution === "passed") return elsewhere ? `Promoted to ${nameOf(place)}` : "Passed out";
  // Carried out as the list said, unless somebody changed the class by hand since.
  return place && e.toClassId && !place.classId.equals(e.toClassId) ? `Moved to ${nameOf(place)}` : null;
}

/** `laterOf` for everybody of a list that is done. */
export async function laterWords(batch: IPromotionBatch, toStatus: AcademicYearStatus): Promise<Map<string, string>> {
  const school = batch.tenantId;
  const [places, classes, sections] = await Promise.all([
    Enrolment.find({ tenantId: school, academicYearId: batch.toAcademicYearId }).select("studentId classId sectionId status").lean(),
    SchoolClass.find({ tenantId: school }).select("name").lean(),
    Section.find({ tenantId: school, academicYearId: batch.toAcademicYearId }).select("classId name").lean(),
  ]);
  const placeOf = new Map(places.map((p) => [p.studentId.toString(), p]));
  const className = new Map(classes.map((c) => [c._id.toString(), c.name]));
  const sectionName = new Map(sections.map((s) => [s._id.toString(), s.name]));
  const counts = sectionCounts(sections);
  const nameOf = (p: Pick<IEnrolment, "classId" | "sectionId">) => sectionedName(className.get(p.classId.toString()) ?? "another class", sectionName.get(String(p.sectionId)), counts.get(p.classId.toString()) ?? 0);
  return new Map(
    batch.entries.flatMap((e) => {
      const words = laterOf(e, placeOf.get(e.studentId.toString()), nameOf, toStatus === "closed");
      return words ? [[e.studentId.toString(), words] as const] : [];
    })
  );
}

/** A list as it leaves the API: an open one as the running year is now, one that is done (or cancelled) as it was. */
export async function toPromotionDto(batch: IPromotionBatch, running: Year, to: Year): Promise<PromotionDto> {
  const open = batch.status === "draft" || batch.status === "submitted" || batch.status === "approved";
  const [targets, exams, runningSections] = await Promise.all([
    targetsOf(batch.tenantId, to._id),
    open ? examsOf(batch.tenantId, running._id) : [],
    Section.find({ tenantId: batch.tenantId, academicYearId: running._id }).select("classId name notNext").lean(),
  ]);
  const now = open ? await inStep(batch.tenantId, batch, targets) : { entries: batch.entries, gone: new Set<string>(), joined: [] };
  const later = batch.status === "applied" ? await laterWords(batch, to.status) : new Map<string, string>();
  const entries = batch.status === "approved" ? now.entries : now.entries.filter((e) => !now.gone.has(e.studentId.toString()));
  // A class with one section is not named with it (`sectionedName`): how many each class has, this year and the next.
  const sectionsNow = sectionCounts(runningSections);
  const sectionsNext = new Map(targets.map((t) => [t.classId, t.sections.length]));
  const count = (outcome: PromotionOutcome) => entries.filter((e) => e.outcome === outcome).length;
  const ranks = classRanks(targets);
  const goesOn = (classId: Types.ObjectId) => {
    const { next, choices } = classAbove(targets, atOf(targets, classId));
    return !!next || choices.length > 0;
  };
  return {
    id: batch._id.toString(),
    version: batch.__v,
    status: batch.status,
    fromYear: { id: running._id.toString(), name: running.name },
    toYear: { id: to._id.toString(), name: to.name },
    summary: { total: entries.length, promote: count("promote"), retain: count("retain"), pending: count("pending"), leave: count("leave") },
    exams,
    resultExam: batch.resultExam ? { id: batch.resultExam.examId.toString(), name: batch.resultExam.name } : null,
    passPercent: batch.passPercent ?? DEFAULT_PASS_PERCENT,
    noStayUpTo: noStayDto(targets, batch),
    createdBy: person(batch.createdBy),
    createdAt: batch.createdAt.toISOString(),
    submitted: batch.submitted ? { by: person(batch.submitted.by), at: batch.submitted.at.toISOString() } : null,
    decision: batch.decision ? { outcome: batch.decision.outcome, by: person(batch.decision.by), at: batch.decision.at.toISOString(), note: batch.decision.note ?? null } : null,
    appliedAt: batch.appliedAt ? batch.appliedAt.toISOString() : null,
    entries: entries.map((e) => ({
      studentId: e.studentId.toString(),
      name: e.name,
      admissionNumber: e.admissionNumber,
      from: { classId: e.fromClassId.toString(), className: e.fromClassName, sectionId: e.fromSectionId ? e.fromSectionId.toString() : null, sectionName: e.fromSectionName ?? null, sectionCount: sectionsNow.get(e.fromClassId.toString()) ?? 0 },
      outcome: e.outcome,
      to: e.toClassId && e.toClassName ? { classId: e.toClassId.toString(), className: e.toClassName, sectionId: e.toSectionId ? e.toSectionId.toString() : null, sectionName: e.toSectionName ?? null, sectionCount: sectionsNext.get(e.toClassId.toString()) ?? 0 } : null,
      result: e.resultFrom ? { percent: e.percent ?? null, failed: [...(e.failedSubjects ?? [])], incomplete: !!e.incomplete, from: e.resultFrom } : null,
      later: later.get(e.studentId.toString()) ?? null,
      newcomer: !!e.newcomer,
      couldGoOn: open && e.outcome === "leave" && !!e.lastClass && goesOn(e.fromClassId),
      closedClass: e.closedClass ?? null,
    })),
    joined: batch.status === "approved" ? now.joined.map((e) => ({ studentId: e.studentId.toString(), name: e.name, className: e.fromClassName })) : [],
    dues: batch.dues ? { students: batch.dues.students.length, reason: batch.dues.reason, by: batch.dues.by.name } : null,
    targets: targets.map((t, at) => {
      const above = classAbove(targets, at);
      return {
        classId: t.classId,
        className: t.className,
        capacity: t.capacity,
        sections: t.sections,
        nextId: above.next?.classId ?? null,
        choices: above.choices.map(choiceOf),
        rank: ranks[at],
        last: above.last,
        blocked: blockedBy(above.withoutStreams),
        removed: runningSections.flatMap((s) => (open && s.notNext && s.classId.toString() === t.classId ? [s.name] : [])).sort(),
      };
    }),
  };
}
