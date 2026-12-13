import { Types } from "mongoose";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { ClassTest, type IClassTest } from "../../classroom/models/ClassWork";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Notify } from "../../notifications/services/events";
import { Subject } from "../../subjects/models/Subject";
import { Allotment } from "../../subjects/models/Allotment";
import { Timetable } from "../../timetable/models/Timetable";
import { activeUnits } from "../../timetable/services/unit";
import { EXAM_TYPE_INFO } from "../constants";
import type { IExam } from "../models/Exam";
import { asId, fromDay, toDay } from "./dto";
import { daysOffBetween } from "./holidays";

/** A class test that stands on a day a paper was put on. */
export interface TestOnDay {
  label: string;
  subjectName: string;
  date: string;
}

/**
 * A paper of a **full exam** put on a day one of its classes already has a class test (2026-12-13): the paper is saved (the exam comes
 * first, and the school cannot take a teacher's test away), the school is told which tests are there, and each test's teacher is asked to
 * move it. A unit or monthly test goes on top of a school day, as a class test does, so it says nothing.
 */
export async function testsOnPaperDays(tenantId: string, actorId: string, exam: IExam, classIds: string[], dates: string[]): Promise<TestOnDay[]> {
  if (!EXAM_TYPE_INFO[exam.type].full || classIds.length === 0 || dates.length === 0) return [];
  const school = asId(tenantId);
  const tests = await ClassTest.find({ tenantId: school, academicYearId: exam.academicYearId, classId: { $in: classIds.map(asId) }, date: { $in: dates.map(fromDay) } })
    .sort({ date: 1 })
    .lean();
  // One whose marks are in was held: there is nothing to move.
  const coming = tests.filter((t) => !held(t));
  return (await withTeachers(tenantId, exam.academicYearId, coming)).map(({ teacherIds, unit, subjectName, date }) => {
    Notify.testClash(tenantId, actorId, { unit, subjectName, date, examName: exam.name, teacherIds });
    return { label: unit.label, subjectName, date };
  });
}

/**
 * A holiday or a special day without classes was put on these days (2026-12-13): the teacher of each test still to be held there is asked to
 * move it. `wasOff` is what the same entry already covered before the change: those were told of when it was put there.
 */
export function testsOnDaysOff(tenantId: string, actorId: string, from: string, to: string, wasOff: (day: string, classId: string) => boolean = () => false): void {
  Notify.testsOnDayOff(tenantId, actorId, async () => {
    const today = todayInIndia();
    const start = from > today ? from : today;
    const yearId = to < start ? null : await AcademicYearService.activeYearId(tenantId);
    if (!yearId) return [];
    const tests = await ClassTest.find({ tenantId: asId(tenantId), academicYearId: yearId, date: { $gte: fromDay(start), $lte: fromDay(to) } }).sort({ date: 1 }).lean();
    const fresh = tests.filter((t) => !held(t) && !wasOff(toDay(t.date), t.classId.toString()));
    if (fresh.length === 0) return [];
    const off = await daysOffBetween(tenantId, start, to);
    const reason = new Map(fresh.map((t) => [t._id.toString(), off(toDay(t.date), t.classId.toString())]));
    const closed = fresh.filter((t) => ["holiday", "no_classes"].includes(reason.get(t._id.toString())?.kind ?? ""));
    return (await withTeachers(tenantId, yearId, closed)).map((t) => ({ ...t, why: reason.get(t.testId)!.name }));
  });
}

const held = (t: IClassTest) => t.marks.some((m) => m.absent || m.marks !== null);

/** Each test with its class's name, its subject and the subject's teachers there: the class's list, and whoever the timetable puts on it. */
async function withTeachers(tenantId: string, yearId: Types.ObjectId, tests: IClassTest[]) {
  if (tests.length === 0) return [];
  const school = asId(tenantId);
  const keyOf = (u: { classId: Types.ObjectId | string; sectionId?: Types.ObjectId | string | null }) => `${u.classId}:${u.sectionId ?? ""}`;
  const [units, subjects, allotments, timetables] = await Promise.all([
    activeUnits(tenantId),
    Subject.find({ tenantId: school, _id: { $in: tests.map((t) => t.subjectId) } }).select("name").lean(),
    Allotment.find({ tenantId: school, academicYearId: yearId, classId: { $in: tests.map((t) => t.classId) } }).select("classId sectionId subjectId teacherId").lean(),
    Timetable.find({ tenantId: school, academicYearId: yearId, classId: { $in: tests.map((t) => t.classId) } }).select("classId sectionId cells").lean(),
  ]);
  const labelOf = new Map(units.map((u) => [keyOf(u), u.label]));
  const nameOf = new Map(subjects.map((s) => [s._id.toString(), s.name]));
  return tests.flatMap((t) => {
    const label = labelOf.get(keyOf(t));
    if (!label) return [];
    const mine = (x: { classId: Types.ObjectId; sectionId?: Types.ObjectId | null }) => keyOf(x) === keyOf(t);
    const teacherIds = [
      ...allotments.filter((a) => mine(a) && a.subjectId.equals(t.subjectId)).map((a) => a.teacherId),
      ...timetables.filter(mine).flatMap((w) => w.cells.flatMap((c) => c.lessons.filter((l) => l.subjectId.equals(t.subjectId)).map((l) => l.teacherId))),
    ].filter((id): id is Types.ObjectId => !!id);
    return [
      {
        testId: t._id.toString(),
        unit: { classId: t.classId.toString(), sectionId: t.sectionId?.toString() ?? null, label, yearId },
        subjectName: nameOf.get(t.subjectId.toString()) ?? "A subject",
        date: toDay(t.date),
        teacherIds: [...new Set(teacherIds.map(String))],
      },
    ];
  });
}
