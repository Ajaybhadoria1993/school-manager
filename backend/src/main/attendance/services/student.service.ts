import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { AttendanceDay, type AttendanceStatus } from "../../classroom/models/AttendanceDay";
import { CalendarService } from "../../classroom/services/calendar.service";
import { childrenOf } from "../../classroom/services/children";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { activeUnits, resolveUnit, sectionedName } from "../../timetable/services/unit";
import type { StudentsQuery } from "../schemas/attendance.schemas";
import { SpecialDayService } from "../../timetable/services/specialDay.service";
import { eachDay, schoolDays, weekdayOf, workingDaysBetween } from "./schoolDays";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const fromDay = (day: string) => new Date(`${day}T00:00:00.000Z`);

type Counts = Record<AttendanceStatus, number>;
const countOf = (statuses: AttendanceStatus[]): Counts => ({
  present: statuses.filter((s) => s === "present").length,
  absent: statuses.filter((s) => s === "absent").length,
  late: statuses.filter((s) => s === "late").length,
  half_day: statuses.filter((s) => s === "half_day").length,
  leave: statuses.filter((s) => s === "leave").length,
});
/** Late and half day count as there; leave and absent do not (the same rule as the parent's page). */
const percentOf = (c: Counts) => {
  const days = c.present + c.absent + c.late + c.half_day + c.leave;
  return days === 0 ? null : Math.round(((c.present + c.late + c.half_day) / days) * 100);
};

interface MonthRow {
  month: string;
  /** The school's working days of the month, all of them, and the ones that have gone. */
  total: number;
  gone: number;
  present: number;
  absent: number;
  /** Days of leave: the child did not come, and it is said so apart from Absent. */
  leave: number;
  notTaken: number;
  /** Gone days before the child joined. */
  beforeJoining: number;
  percent: number | null;
}

interface Place {
  classId: string;
  sectionId: string | null;
  yearId: Types.ObjectId;
  /** The section's name ("A"), shown with each child when a class's sections are read together. */
  section: string | null;
}

/**
 * The school reads the students' attendance of a class for any days (2026-11-06): one section, or the whole class (every section), each
 * child with the marks of the days attendance was taken, the reason of an absence, and the counts. The days nobody took are not marks
 * (not Present): "not taken" says so.
 */
export class StudentAttendanceService {
  /** The places a question is about: the one section, the class itself when it has none, or every section of the class. */
  private static async places(tenantId: string, query: StudentsQuery): Promise<{ label: string; places: Place[] }> {
    if (query.sectionId !== "all") {
      const unit = await resolveUnit(tenantId, query.classId, query.sectionId === "none" ? null : query.sectionId);
      // A section says its name only when the class has more than one (Class 5A), else it is just the class (Class 5).
      const sections = unit.sectionId ? await Section.countDocuments({ tenantId: asId(tenantId), classId: asId(unit.classId), academicYearId: unit.yearId }) : 0;
      return { label: sectionedName(unit.className, unit.sectionName, sections), places: [{ classId: unit.classId, sectionId: unit.sectionId, yearId: unit.yearId, section: unit.sectionName }] };
    }
    const school = asId(tenantId);
    const klass = await SchoolClass.findOne({ _id: query.classId, tenantId: school }).select("name").lean();
    if (!klass) throw ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
    // The sections of the year being read: the running one, or a past one the school is looking at.
    const yearId = await AcademicYearService.shownYearId(tenantId);
    if (!yearId) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    const sections = await Section.find({ tenantId: school, classId: klass._id, academicYearId: yearId }).select("name").lean();
    if (sections.length === 0) return { label: klass.name, places: [{ classId: query.classId, sectionId: null, yearId, section: null }] };
    sections.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    return { label: klass.name, places: sections.map((s) => ({ classId: query.classId, sectionId: s._id.toString(), yearId, section: s.name })) };
  }

  static async range(tenantId: string, query: StudentsQuery) {
    const { label, places } = await StudentAttendanceService.places(tenantId, query);
    const now = indiaNow();
    const to = query.to > now.date ? now.date : query.to;
    const dates = query.from > to ? [] : eachDay(query.from, to);
    const school = asId(tenantId);

    const lists = await Promise.all(places.map((p) => childrenOf(tenantId, p)));
    const childIds = lists.flat().map((c) => asId(c.id));
    const [holidays, docs, childDocs] = await Promise.all([
      dates.length === 0 ? Promise.resolve([]) : CalendarService.holidaysBetween(school, query.from, to),
      dates.length === 0
        ? Promise.resolve([])
        : AttendanceDay.find({
            tenantId: school,
            classId: asId(query.classId),
            sectionId: { $in: places.map((p) => (p.sectionId ? asId(p.sectionId) : null)) },
            date: { $gte: fromDay(query.from), $lte: fromDay(to) },
          })
            .sort({ date: 1 })
            .lean(),
      // A child's days follow the child: what was taken in a class or section they have since left is theirs too.
      dates.length === 0 || childIds.length === 0
        ? Promise.resolve([])
        : AttendanceDay.find({ tenantId: school, "marks.studentId": { $in: childIds }, date: { $gte: fromDay(query.from), $lte: fromDay(to) } })
            .sort({ date: 1 })
            .lean(),
    ]);
    const takenOn = new Set(docs.map((d) => dayOf(d.date)));
    // A special day without classes for this class reads like a holiday in its register.
    const noClasses = dates.length === 0 ? null : await SpecialDayService.noClasses(school, query.from, to);
    const days = dates.map((date) => ({
      date,
      weekday: weekdayOf(date),
      holiday: holidays.find((h) => h.startDate <= date && h.endDate >= date)?.title ?? noClasses?.(query.classId, date) ?? null,
      taken: takenOn.has(date),
    }));

    // A child's marks count from the day they joined, and never on a holiday or a day without classes.
    const joinedOn = new Map(
      (await Student.find({ tenantId: school, _id: { $in: childIds } }).select("admissionDate").lean()).map((s) => [s._id.toString(), dayOf(s.admissionDate)])
    );
    const closed = new Set(days.filter((d) => d.holiday).map((d) => d.date));

    const students = places.flatMap((place, i) =>
      lists[i].map((c) => {
        // One mark a day: if two days' records name the child (a move on the same day), the one saved last is the child's.
        const byDate = new Map<string, { status: AttendanceStatus; reason: string | null; saved: number }>();
        for (const d of childDocs) {
          const mark = d.marks.find((m) => m.studentId.toString() === c.id);
          const date = dayOf(d.date);
          if (closed.has(date) || date < (joinedOn.get(c.id) ?? "")) continue;
          if (mark && (byDate.get(date)?.saved ?? 0) <= d.updatedAt.getTime()) byDate.set(date, { status: mark.status, reason: mark.reason ?? null, saved: d.updatedAt.getTime() });
        }
        const records = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, m]) => ({ date, status: m.status, reason: m.reason }));
        const counts = countOf(records.map((r) => r.status));
        return { id: c.id, name: c.name, admissionNumber: c.admissionNumber, rollNumber: c.rollNumber, section: place.section, records, tally: { ...counts, days: records.length, percent: percentOf(counts) } };
      })
    );
    const total = countOf(students.flatMap((s) => s.records.map((r) => r.status)));
    return {
      label,
      from: query.from,
      to,
      // The school's working days of the whole range asked (the days still to come too).
      workingDays: await workingDaysBetween(tenantId, query.from, query.to),
      days,
      students,
      summary: { students: students.length, ...total, percent: percentOf(total) },
    };
  }

  /**
   * One child's attendance for the session being read (2026-12-23, the owner): the school's working days of the session (the same number the dashboard
   * shows for the year) and the ones that have gone since it began, and of those how many the child was present (late and half day count as there) and
   * absent, and on leave (apart), with the percentage, and each month with its own. The days before the child joined are the school's days too, but the child has
   * none of them (`beforeJoining`: neither present, absent nor "not taken"). A day has gone once it is over, or today once it was taken for the child;
   * a holiday, a day without classes and a day the school does not run never count, whatever was marked on it.
   */
  static async summary(tenantId: string, studentId: string) {
    const school = asId(tenantId);
    const student = await Student.findOne({ _id: asId(studentId), tenantId: school }).select("firstName lastName admissionDate").lean();
    if (!student) throw ApiError.notFound("Student not found", "STUDENT_NOT_FOUND");
    const year = await AcademicYearService.shownYear(tenantId);
    if (!year) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    const from = dayOf(year.startDate);
    const to = dayOf(year.endDate);
    const joined = dayOf(student.admissionDate);
    const today = indiaNow().date;

    const [days, docs, placed] = await Promise.all([
      schoolDays(tenantId, from, to),
      AttendanceDay.find({ tenantId: school, "marks.studentId": asId(studentId), date: { $gte: fromDay(from), $lte: fromDay(to) } })
        .select({ date: 1, updatedAt: 1, marks: { $elemMatch: { studentId: asId(studentId) } } })
        .lean(),
      Enrolment.findOne({ tenantId: school, studentId: asId(studentId), academicYearId: year._id }).select("classId").lean(),
    ]);
    // A special day without classes for the child's class reads like a holiday for them.
    const noClasses = placed ? await SpecialDayService.noClasses(school, from, to) : null;
    // One mark a day: the one saved last is the child's.
    const marks = new Map<string, { status: AttendanceStatus; saved: number }>();
    for (const d of docs) {
      const date = dayOf(d.date);
      const mark = d.marks?.[0];
      if (mark && (marks.get(date)?.saved ?? 0) <= d.updatedAt.getTime()) marks.set(date, { status: mark.status, saved: d.updatedAt.getTime() });
    }

    const months = new Map<string, MonthRow>();
    const monthOf = (key: string) => {
      const row = months.get(key) ?? { month: key, total: 0, gone: 0, present: 0, absent: 0, leave: 0, notTaken: 0, beforeJoining: 0, percent: null };
      months.set(key, row);
      return row;
    };
    const sum = { total: 0, gone: 0, present: 0, absent: 0, leave: 0, beforeJoining: 0 };
    for (const day of days) {
      if (!day.working || day.holiday || (placed && noClasses?.(placed.classId.toString(), day.date))) continue;
      const row = monthOf(day.date.slice(0, 7));
      row.total += 1;
      sum.total += 1;
      const mark = day.date < joined ? undefined : marks.get(day.date);
      // A day still to come, or today before it was taken, has not gone yet.
      if (day.date > today || (day.date === today && !mark)) continue;
      row.gone += 1;
      sum.gone += 1;
      if (day.date < joined) {
        row.beforeJoining += 1;
        sum.beforeJoining += 1;
      } else if (!mark) row.notTaken += 1;
      else if (mark.status === "leave") {
        row.leave += 1;
        sum.leave += 1;
      } else if (mark.status === "absent") {
        row.absent += 1;
        sum.absent += 1;
      } else {
        row.present += 1;
        sum.present += 1;
      }
    }
    // Leave (2026-12-23, owner) is left out of the percentage, as it is for teachers and staff: present out of present and absent.
    const percent = (present: number, away: number) => (present + away === 0 ? null : Math.round((present / (present + away)) * 100));
    return {
      student: { id: studentId, name: `${student.firstName} ${student.lastName}`.trim() },
      year: year.name,
      from,
      to,
      today,
      joined: joined > from ? joined : null,
      workingDays: { total: sum.total, sofar: sum.gone },
      present: sum.present,
      absent: sum.absent,
      leave: sum.leave,
      notTaken: sum.gone - sum.present - sum.absent - sum.leave - sum.beforeJoining,
      beforeJoining: sum.beforeJoining,
      percent: percent(sum.present, sum.absent),
      // Only the months that have begun to go: a month still to come is nothing to read yet.
      months: [...months.values()]
        .filter((m) => m.gone > 0)
        .sort((a, b) => a.month.localeCompare(b.month))
        .map((m) => ({ ...m, percent: percent(m.present, m.absent) })),
    };
  }

  /**
   * The classes (or sections) with children that have not taken today's attendance: only on a day school runs (not a holiday), and once
   * school has started: the first thing a principal asks. With no timing set for the school, any day but Sunday.
   */
  static async today(tenantId: string) {
    const now = indiaNow();
    const [day] = await schoolDays(tenantId, now.date, now.date);
    const none: { classId: string; sectionId: string | null; label: string }[] = [];
    if (day.holiday || !day.working) return { date: now.date, working: false, holiday: day.holiday, pending: none };
    if (day.start !== null && now.minutes < day.start) return { date: now.date, working: true, holiday: null, pending: none };
    const school = asId(tenantId);
    const units = await activeUnits(tenantId);
    if (units.length === 0) return { date: now.date, working: true, holiday: null, pending: none };
    const [counts, taken] = await Promise.all([
      Enrolment.aggregate<{ _id: { classId: Types.ObjectId; sectionId: Types.ObjectId | null } }>([
        { $match: { tenantId: school, academicYearId: units[0].yearId, status: "active" } },
        { $group: { _id: { classId: "$classId", sectionId: "$sectionId" } } },
      ]),
      AttendanceDay.find({ tenantId: school, date: fromDay(now.date) }).select("classId sectionId partial").lean(),
    ]);
    const key = (classId: Types.ObjectId | string, sectionId: Types.ObjectId | string | null) => `${classId.toString()}:${sectionId ? sectionId.toString() : "-"}`;
    const hasChildren = new Set(counts.map((c) => key(c._id.classId, c._id.sectionId)));
    // How many sections each class has: a class with one is named as the class alone.
    const sectionsOf = new Map<string, number>();
    for (const u of units) if (u.sectionId) sectionsOf.set(u.classId, (sectionsOf.get(u.classId) ?? 0) + 1);
    // A class with no classes today (a special day) has no attendance to take.
    const off = await SpecialDayService.noClasses(school, now.date);
    // A day the school only partly marked (one child at a time) is not a day that was taken.
    const done = new Set(taken.filter((d) => !d.partial).map((d) => key(d.classId, d.sectionId)));
    return {
      date: now.date,
      working: true,
      holiday: null,
      pending: units.filter((u) => hasChildren.has(key(u.classId, u.sectionId)) && !done.has(key(u.classId, u.sectionId)) && !off(u.classId)).map((u) => ({ classId: u.classId, sectionId: u.sectionId, label: sectionedName(u.className, u.sectionName, sectionsOf.get(u.classId) ?? 0) })),
    };
  }
}

