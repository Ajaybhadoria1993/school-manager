import { Types } from "mongoose";
import { Enrolment } from "../../students/models/Enrolment";
import { Allotment } from "../models/Allotment";
import { SubjectChoice } from "../models/SubjectChoice";

/**
 * Who takes which subject (2026-12-22, docs/exams.md > Who takes which subject). The rule lives here and nowhere else: the marks sheet, results,
 * publishing, report cards, the rank, the pass list, admit cards, marksheets, the parent's pages and the exam timetable all ask it.
 */

/** What one section studies: each subject with the key of the choice it is one of, null for one everyone studies. */
export type UnitSubjects = ReadonlyMap<string, string | null>;

export interface Choice {
  takes: ReadonlySet<string>;
  notTaking: ReadonlySet<string>;
}

/**
 * Whether a child takes a subject:
 * - another section of the class studies it and theirs does not (streams as sections): no;
 * - said for this child: what was said;
 * - they chose another subject of the same choice: no;
 * - else yes. Nothing recorded, or no subjects set up for the class, changes nothing.
 */
export function takesSubject(subjectId: string, unit: UnitSubjects | undefined, classSubjects: ReadonlySet<string> | undefined, choice: Choice | undefined): boolean {
  if (unit && unit.size > 0 && !unit.has(subjectId)) return !classSubjects?.has(subjectId);
  if (choice?.takes.has(subjectId)) return true;
  if (choice?.notTaking.has(subjectId)) return false;
  const group = unit?.get(subjectId);
  return !group || !choice || ![...choice.takes].some((id) => unit!.get(id) === group);
}

/** The choices (by their key) a child has not made yet: they still take two or more of its subjects and none was chosen. */
export function pendingChoices(unit: UnitSubjects | undefined, classSubjects: ReadonlySet<string> | undefined, choice: Choice | undefined): string[] {
  const groups = new Map<string, string[]>();
  for (const [subjectId, group] of unit ?? []) if (group) groups.set(group, [...(groups.get(group) ?? []), subjectId]);
  return [...groups]
    .filter(([, members]) => members.filter((id) => takesSubject(id, unit, classSubjects, choice)).length > 1 && !members.some((id) => choice?.takes.has(id)))
    .map(([group]) => group);
}

/** The choices of a set of children in one year, read once. */
export interface Takers {
  takes: (studentId: string, subjectId: string) => boolean;
  /** The subject is one of a choice this child has not made yet. */
  undecided: (studentId: string, subjectId: string) => boolean;
}

const unitOf = (classId: unknown, sectionId: unknown) => `${String(classId)}:${String(sectionId ?? "")}`;

export async function takersOf(school: Types.ObjectId, yearId: Types.ObjectId, studentIds: (string | Types.ObjectId)[]): Promise<Takers> {
  const ids = studentIds.map((id) => new Types.ObjectId(String(id)));
  const [seats, chosen] = await Promise.all([
    Enrolment.find({ tenantId: school, academicYearId: yearId, studentId: { $in: ids } }).select("studentId classId sectionId").lean(),
    SubjectChoice.find({ tenantId: school, academicYearId: yearId, studentId: { $in: ids } }).lean(),
  ]);
  const rows = await Allotment.find({ tenantId: school, academicYearId: yearId, classId: { $in: seats.map((s) => s.classId) } }).select("classId sectionId subjectId groupKey").lean();

  const units = new Map<string, Map<string, string | null>>();
  const classes = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = unitOf(row.classId, row.sectionId);
    const unit = units.get(key) ?? new Map<string, string | null>();
    units.set(key, unit.set(row.subjectId.toString(), row.groupKey ?? null));
    const all = classes.get(row.classId.toString()) ?? new Set<string>();
    classes.set(row.classId.toString(), all.add(row.subjectId.toString()));
  }
  const seatOf = new Map(seats.map((s) => [s.studentId.toString(), s]));
  const choiceOf = new Map(chosen.map((c) => [c.studentId.toString(), { takes: new Set(c.takes.map(String)), notTaking: new Set(c.notTaking.map(String)) }]));
  const about = (studentId: string) => {
    const seat = seatOf.get(studentId);
    return { unit: seat ? units.get(unitOf(seat.classId, seat.sectionId)) : undefined, all: seat ? classes.get(seat.classId.toString()) : undefined, choice: choiceOf.get(studentId) };
  };
  return {
    takes: (studentId, subjectId) => {
      const { unit, all, choice } = about(studentId);
      return takesSubject(subjectId, unit, all, choice);
    },
    undecided: (studentId, subjectId) => {
      const { unit, all, choice } = about(studentId);
      const group = unit?.get(subjectId);
      return !!group && pendingChoices(unit, all, choice).includes(group);
    },
  };
}

/**
 * Whether a child is on a paper: they take its subject, or were given something in it (marks entered before the choice was changed are never
 * lost). An absence alone of a subject they do not take says nothing and counts for nothing.
 */
export const onPaper = (takers: Takers, studentId: string, subjectId: string, row?: { absent: boolean } | null): boolean => takers.takes(studentId, subjectId) || (!!row && !row.absent);
