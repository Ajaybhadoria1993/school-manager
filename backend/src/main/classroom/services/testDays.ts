import { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { EXAM_TYPE_INFO } from "../../exams/constants";
import { Exam } from "../../exams/models/Exam";
import { ExamPaper } from "../../exams/models/ExamPaper";
import { LIVE } from "../../exams/services/live";
import { daysOffAhead } from "../../exams/services/holidays";
import { shortDay } from "../../exams/services/text";
import { SchoolEvent } from "../../schoolEvents/models/SchoolEvent";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { CalendarEvent } from "../models/CalendarEvent";
import { fromDay, toDay } from "./calendar.service";

/**
 * The days a class test cannot be put on, beyond the days without school (2026-12-18, the owner: "holidays, event mein koi test nahi, bade exam ho to bhi nahi,
 * message mein bata dena, choose another date"). Without school (a Sunday, a holiday, a day without classes) is `daysOffBetween`; this adds
 * - an **event**: one the school put on its calendar (kind "event"), or a function of Events and functions (for the whole school or the classes it names);
 * - a day the class **writes a full exam** (a paper of the class on that day), which the test form could not say before it was saved.
 */

/** The events (calendar events and school functions) over these days, as "what is on that day, for that class". */
export async function eventsBetween(tenantId: string, from: string, to: string): Promise<(day: string, classId?: string) => { title: string } | null> {
  const school = new Types.ObjectId(tenantId);
  const [calendar, functions] = await Promise.all([
    CalendarEvent.find({ tenantId: school, kind: "event", startDate: { $lte: fromDay(to) }, endDate: { $gte: fromDay(from) } }).select("title startDate endDate").lean(),
    SchoolEvent.find({ tenantId: school, startDate: { $lte: to }, endDate: { $gte: from } }).select("title startDate endDate classIds").lean(),
  ]);
  return (day, classId) => {
    const marked = calendar.find((e) => toDay(e.startDate) <= day && toDay(e.endDate) >= day);
    if (marked) return { title: marked.title };
    const function_ = functions.find((e) => e.startDate <= day && e.endDate >= day && (e.classIds.length === 0 || (!!classId && e.classIds.some((c) => c.toString() === classId))));
    return function_ ? { title: function_.title } : null;
  };
}

/** The days of these days on which the class writes a full exam, with the exams' names. */
async function examDaysOfClass(tenantId: string, yearId: Types.ObjectId, classId: string, from: string, to: string): Promise<Map<string, string[]>> {
  const school = new Types.ObjectId(tenantId);
  const papers = await ExamPaper.find({ ...LIVE, tenantId: school, academicYearId: yearId, classIds: new Types.ObjectId(classId), date: { $gte: fromDay(from), $lte: fromDay(to) } }).select("examId date").lean();
  if (papers.length === 0) return new Map();
  const exams = await Exam.find({ ...LIVE, tenantId: school, _id: { $in: [...new Set(papers.map((p) => p.examId.toString()))].map((id) => new Types.ObjectId(id)) } }).select("name type").lean();
  const full = new Map(exams.filter((e) => EXAM_TYPE_INFO[e.type].full).map((e) => [e._id.toString(), e.name]));
  const days = new Map<string, string[]>();
  for (const p of papers) {
    const name = full.get(p.examId.toString());
    if (!name) continue;
    const day = toDay(p.date);
    const names = days.get(day) ?? [];
    if (!names.includes(name)) names.push(name);
    days.set(day, names);
  }
  return days;
}

/**
 * Every day from today to the end of the running year that a class test of this class cannot be put on, with why and the words to show under the date
 * ("19 Dec has Sports Day"): the days without school, the events and the days the class writes a full exam. What the test form does not offer.
 */
export async function testDaysOffAhead(tenantId: string, classId: string): Promise<{ date: string; reason: string; message: string }[]> {
  const items = new Map((await daysOffAhead(tenantId, classId)).map((d) => [d.date, d]));
  const yearId = await AcademicYearService.activeYearId(tenantId);
  const year = yearId ? await AcademicYear.findOne({ _id: yearId, tenantId: new Types.ObjectId(tenantId) }).select("endDate").lean() : null;
  if (!yearId || !year) return [...items.values()];
  const from = todayInIndia();
  const last = year.endDate.toISOString().slice(0, 10);
  const [events, exams, klass] = await Promise.all([
    eventsBetween(tenantId, from, last),
    examDaysOfClass(tenantId, yearId, classId, from, last),
    SchoolClass.findOne({ tenantId: new Types.ObjectId(tenantId), _id: new Types.ObjectId(classId) }).select("name").lean(),
  ]);
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${last}T00:00:00Z`); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    if (items.has(date)) continue;
    const event = events(date, classId);
    if (event) items.set(date, { date, reason: event.title, message: `${shortDay(date)} has ${event.title}` });
    else if (exams.has(date)) items.set(date, { date, reason: exams.get(date)!.join(" and "), message: `${klass?.name ?? "This class"} writes ${exams.get(date)!.join(" and ")} on ${shortDay(date)}` });
  }
  return [...items.values()].sort((a, b) => a.date.localeCompare(b.date));
}
