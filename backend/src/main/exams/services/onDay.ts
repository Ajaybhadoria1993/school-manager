import { Types } from "mongoose";
import { EXAM_TYPE_INFO } from "../constants";
import { Exam } from "../models/Exam";
import { ExamDuty, roomKeyOf } from "../models/ExamDuty";
import { ExamPaper } from "../models/ExamPaper";
import { ExamRoom } from "../models/ExamRoom";
import { asId, fromDay } from "./dto";
import { LIVE } from "./live";

/**
 * What one date has of the exams (2026-12-03, user: "exam ke time exam ki timing priority rahe, baaki usually jo time set hai wahi rahe; jis class ka
 * exam hai uski; baaki classes mein disturb na ho"). A class with a paper of a **full exam** that date writes it: it has no regular lesson then, and
 * only it. A test goes on top of a day as usual. A teacher on exam duty is in their room from the day's first paper there to its last one's end,
 * whatever the kind of exam. Nothing here changes a timetable or a timing: it is read for that date alone.
 */

export interface ClassOnExam {
  /** The exams the class writes that day, by name. */
  names: string[];
  /** Minutes after midnight: the first paper's start and the last one's end. */
  start: number;
  end: number;
  /** The earliest time to come by, or null when none of those exams gives one. */
  reportAt: number | null;
  papers: { subjectId: string; start: number; end: number }[];
}

export interface DutyOnDay {
  examId: string;
  examName: string;
  room: string;
  teacherIds: string[];
  start: number;
  end: number;
  reportAt: number | null;
}

export interface ExamsOnDay {
  /** By class id. */
  classes: Map<string, ClassOnExam>;
  duties: DutyOnDay[];
}

const earlier = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
const reportAtOf = (start: number, before: number | null | undefined) => (before ? Math.max(0, start - before) : null);

export async function examsOnDay(tenantId: string, yearId: Types.ObjectId, date: string): Promise<ExamsOnDay> {
  const school = asId(tenantId);
  const found: ExamsOnDay = { classes: new Map(), duties: [] };
  const papers = await ExamPaper.find({ ...LIVE, tenantId: school, academicYearId: yearId, date: fromDay(date) }).sort({ start: 1 }).lean();
  if (papers.length === 0) return found;
  const examIds = [...new Set(papers.map((p) => p.examId.toString()))].map(asId);
  const [exams, duties, rooms] = await Promise.all([
    Exam.find({ ...LIVE, tenantId: school, _id: { $in: examIds } }).lean(),
    ExamDuty.find({ tenantId: school, examId: { $in: examIds } }).lean(),
    ExamRoom.find({ tenantId: school, examId: { $in: examIds } }).select("examId room classId").lean(),
  ]);
  const examOf = new Map(exams.map((e) => [e._id.toString(), e]));

  for (const p of papers) {
    const exam = examOf.get(p.examId.toString());
    if (!exam || !EXAM_TYPE_INFO[exam.type].full) continue;
    const end = p.start + p.duration;
    for (const id of p.classIds.map(String)) {
      const at = found.classes.get(id) ?? { names: [], start: p.start, end, reportAt: null, papers: [] };
      if (!at.names.includes(exam.name)) at.names.push(exam.name);
      at.start = Math.min(at.start, p.start);
      at.end = Math.max(at.end, end);
      at.reportAt = earlier(at.reportAt, reportAtOf(p.start, exam.reportBefore));
      at.papers.push({ subjectId: p.subjectId.toString(), start: p.start, end });
      found.classes.set(id, at);
    }
  }

  for (const duty of duties) {
    const exam = examOf.get(duty.examId.toString());
    if (!exam) continue;
    // The papers of the day written by a class that sits in this room.
    const inRoom = new Set(rooms.filter((r) => r.examId.equals(duty.examId) && roomKeyOf(r.room) === duty.roomKey).map((r) => r.classId.toString()));
    const theirs = papers.filter((p) => p.examId.equals(duty.examId) && p.classIds.some((c) => inRoom.has(c.toString())));
    if (theirs.length === 0) continue;
    const start = Math.min(...theirs.map((p) => p.start));
    found.duties.push({
      examId: exam._id.toString(),
      examName: exam.name,
      room: duty.room,
      teacherIds: duty.teacherIds.map(String),
      start,
      end: Math.max(...theirs.map((p) => p.start + p.duration)),
      reportAt: reportAtOf(start, exam.reportBefore),
    });
  }
  found.duties.sort((a, b) => a.start - b.start || a.room.localeCompare(b.room, undefined, { numeric: true, sensitivity: "base" }));
  return found;
}
